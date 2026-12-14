import { useEffect, useRef, useState } from 'react';
import { Camera, Images, Plus, Sparkles, X, ArrowRight, Check } from 'lucide-react';
import { Camera as NativeCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { isNativePlatform } from '@/features/auth/authService';
import { draftKey, guestDraft } from '../listingDraft';
import { ConfirmSheet, Sheet } from '@/components/ui/Sheet';
import { Button, inputClass } from '@/components/ui/primitives';
import { Dictate } from '@/components/Dictate';
import { useLanguage } from '@/i18n';
import { useCopy } from '@/i18n/useCopy';
import { notify } from '@/lib/toast';
import { Category, DeliveryType, type User, type Coordinates } from '@/types';
import { PlacePicker } from '@/features/location/PlacePicker';
import { hasCoords, type PlaceValue } from '@/features/location/places';
import { currencyForCountry } from '../../../../api/_lib/domain/markets';
import { getFullDataUrl, compressImage } from '@/services/utils';
import { uploadProductImage } from '@/services/supabase';
import { parseIntent } from '@/features/discovery/intent';
import { analyzeProductImage } from '../analyzeApi';
import { CATEGORIES, categoryLabelKey, normalizeCategory } from '../categories';
import type { NewProductInput } from '../useCreateProduct';
import { SellerFeeHint } from './SellerFeeHint';

interface Props {
    isOpen: boolean;
    onClose: () => void;
    onSubmit: (input: NewProductInput) => Promise<unknown> | void;
    user: User | null;
    onSignIn: () => void;
    userLocation: Coordinates | null;
}
interface Draft {
    note?: string;
    title: string;
    price: string;
    description: string;
    category: Category;
    delivery: DeliveryType;
    condition: 'new' | 'used' | '';
    photos: string[];
    place: PlaceValue | null;
}
const empty: Draft = {
    title: '',
    price: '',
    description: '',
    category: Category.Other,
    delivery: DeliveryType.Meetup,
    condition: '',
    photos: [],
    place: null,
};
function restore(key: string): Draft {
    try {
        const data = JSON.parse((key === guestDraft ? sessionStorage : localStorage).getItem(key) || 'null');
        if (
            data &&
            Array.isArray(data.photos) &&
            data.photos.every((p: unknown) => typeof p === 'string' && /^data:image\/(jpeg|webp);base64,/.test(p))
        )
            return { ...empty, ...data };
    } catch {
        /* storage disabled */
    }
    return empty;
}
export function SellModal({ isOpen, onClose, onSubmit, user, userLocation, onSignIn }: Props) {
    const [key] = useState(() => draftKey(user?.id));
    const [draft, set] = useState(() => restore(key));
    const [note, setNote] = useState(draft.note || '');
    const [discard, setDiscard] = useState(false);
    const [details, setDetails] = useState(false);
    const [preview, setPreview] = useState(false);
    const [busy, setBusy] = useState(false);
    const [processing, setProcessing] = useState(false);
    const [storageError, setStorageError] = useState(false);
    const [analyzing, setAnalyzing] = useState(false);
    const [generated, setGenerated] = useState(false);
    const [undo, setUndo] = useState<Draft | null>(null);
    const job = useRef(0);
    const edited = useRef(
        new Set<keyof Draft>(
            draft === empty ? [] : ['delivery', 'category', ...(draft.price ? ['price' as const] : [])],
        ),
    );
    const file = useRef<HTMLInputElement>(null),
        camera = useRef<HTMLInputElement>(null);
    const uploaded = useRef(new Map<string, string>());
    const { t, language } = useLanguage();
    const c = useCopy();
    const currency = currencyForCountry(user?.country || 'MX');
    const { title, price, description, category, condition, delivery, place, photos } = draft;
    const missing = !photos.length ? c('Añade una foto', 'Add a photo', '请先添加商品照片')
        : !title.trim() ? c('Escribe un título', 'Add a title', '请填写商品标题')
        : !/^\d+(?:\.\d{1,2})?$/.test(price) || Number(price) <= 0 || Number(price) > 1e8
          ? c('Indica un precio válido', 'Enter a valid price', '请填写有效价格')
        : !condition ? c('Elige el estado', 'Choose a condition', '请选择成色')
        : note.trim() ? c('Aplica o borra tu nota', 'Apply or clear your note', '请应用或清空补充说明')
        : '';
    const valid = !missing && hasCoords(place);
    useEffect(() => {
        try {
            const storage = user ? localStorage : sessionStorage;
            if (draft !== empty || note) storage.setItem(key, JSON.stringify({ ...draft, note }));
            else storage.removeItem(key);
            setStorageError(false);
        } catch {
            setStorageError(true);
        }
    }, [draft, key, user, note]);
    const change = (patch: Partial<Draft>) => {
        for (const k of Object.keys(patch)) edited.current.add(k as keyof Draft);
        set((prev) => ({ ...prev, ...patch }));
        setUndo(null);
    };
    async function analyze(pictures: string[], speech: string) {
        const id = ++job.current;
        setAnalyzing(true);
        try {
            const result = await analyzeProductImage(pictures[0], language, pictures.slice(1), speech, currency);
            if (id !== job.current) return;
            if (!result || typeof result.title !== 'string' || typeof result.description !== 'string')
                throw Error('Invalid response');
            set((prev) => ({
                ...prev,
                title: edited.current.has('title') || prev.title ? prev.title : result.title.slice(0, 200),
                description:
                    edited.current.has('description') || prev.description
                        ? prev.description
                        : result.description.slice(0, 5000),
                category:
                    edited.current.has('category') || prev.category !== Category.Other
                        ? prev.category
                        : normalizeCategory(result.category),
                price:
                    edited.current.has('price') || prev.price
                        ? prev.price
                        : Number(result.suggestedPrice) > 0
                          ? String(Math.round(Number(result.suggestedPrice) * 100) / 100)
                          : '',
                delivery:
                    edited.current.has('delivery') || currency !== 'MXN'
                        ? prev.delivery
                        : result.suggestedDeliveryType === 'shipping'
                          ? DeliveryType.Shipping
                          : result.suggestedDeliveryType === 'both'
                            ? DeliveryType.Both
                            : prev.delivery,
            }));
            setGenerated(true);
        } catch {
            if (id === job.current)
                notify.info(c('Reintenta o escribe los datos', 'Try again or fill in manually', '识别暂不可用，可重试或手动填写'));
        } finally {
            if (id === job.current) setAnalyzing(false);
        }
    }
    async function add(files: File[]) {
        setProcessing(true);
        try {
            const next = [...photos];
            for (const f of files.slice(0, 5 - next.length)) {
                next.push(await getFullDataUrl(await compressImage(f, 1200, 0.8, 220)));
                set((prev) => ({ ...prev, photos: [...next] }));
            }
            if (user && !photos.length && next.length) void analyze(next, note);
        } catch {
            notify.error(t('toast.upload_failed'));
        } finally {
            setProcessing(false);
        }
    }
    async function take() {
        if (!isNativePlatform()) {
            camera.current?.click();
            return;
        }
        try {
            const shot = await NativeCamera.getPhoto({
                quality: 90,
                resultType: CameraResultType.Uri,
                source: CameraSource.Camera,
                width: 1200,
            });
            if (shot.webPath)
                await add([
                    new File([await (await fetch(shot.webPath)).blob()], 'photo.jpg', { type: 'image/jpeg' }),
                ]);
        } catch {
            camera.current?.click();
        }
    }
    function applyNote() {
        const text = note.trim();
        const info = parseIntent(text);
        const amount =
            info.max_price || Number(text.match(/(\d[\d,]*)\s*(?:pesos|mxn|比索|元)/i)?.[1]?.replace(/,/g, ''));
        const state =
            /(?:nuevo|nueva|sellado|sellada|sealed|全新|未拆封)/i.test(text) &&
            !/como nuev|no es nuev|no est[aá] sellad|非全新/i.test(text)
                ? 'new'
                : /(?:usado|usada|used|二手)/i.test(text)
                  ? 'used'
                  : undefined;
        change({
            ...(!condition && state ? { condition: state } : {}),
            description: [description, text].filter(Boolean).join(' ').slice(0, 5000),
            ...(!edited.current.has('price') && amount > 0 ? { price: String(amount) } : {}),
            ...(!edited.current.has('delivery') && info.delivery && currency === 'MXN'
                ? { delivery: info.delivery as DeliveryType }
                : {}),
        });
        setUndo(draft);
        setNote('');
    }
    async function submit() {
        if (!valid || !hasCoords(place) || busy) return;
        if (!user) {
            onSignIn();
            return;
        }
        setBusy(true);
        try {
            const urls: string[] = [];
            for (const photo of photos) {
                let url = uploaded.current.get(photo);
                if (!url) {
                    const blob = await (await fetch(photo)).blob();
                    const result = await uploadProductImage(
                        new File([blob], blob.type === 'image/webp' ? 'photo.webp' : 'photo.jpg', {
                            type: blob.type,
                        }),
                    );
                    if (!result) throw Error(t('toast.upload_failed'));
                    url = result;
                    uploaded.current.set(photo, result);
                }
                urls.push(url);
            }
            const result = await onSubmit({
                seller: user,
                title: title.trim(),
                price: Number(price),
                currency,
                images: urls,
                description,
                condition: condition || 'used',
                category,
                deliveryType: delivery,
                location: { latitude: Number(place.lat.toFixed(2)), longitude: Number(place.lng.toFixed(2)) },
                locationName: '',
            });
            if (result)
                try {
                    localStorage.removeItem(key);
                } catch {
                    /* unavailable */
                }
        } catch (err) {
            notify.fromError(err, t('toast.upload_failed'));
        } finally {
            setBusy(false);
        }
    }
    const label = 'block text-sm font-semibold space-y-1';
    const selectFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
        void add(Array.from(e.target.files || []));
        e.target.value = '';
    };
    const clear = () => {
        job.current++;
        edited.current.clear();
        uploaded.current.clear();
        setDetails(false);
        set(empty);
        setUndo(null);
        setAnalyzing(false);
        setGenerated(false);
        setNote('');
    };
    return (
        <>
        <Sheet
            key={preview ? 'preview' : details ? 'details' : 'photos'}
            open={isOpen}
            closeLabel={t('modal.close')}
            bodyClassName="pb-4"
            onClose={onClose}
            dismissible={!busy}
            hideClose={busy}
            variant="bottom"
            size="lg"
            title={
                preview ? c('3/3 · Vista previa', '3/3 · Preview', '3/3 · 发布预览')
                    : details ? c('2/3 · Entrega y detalles', '2/3 · Delivery & details', '2/3 · 交易与描述')
                    : c('1/3 · Tu producto', '1/3 · Your item', '1/3 · 发布商品')
            }
            footer={
                <div className="space-y-2">
                    {storageError && (
                        <p className="text-red-700 text-sm">
                            {c('No se guardó el borrador local', 'Local draft not saved', '本机草稿保存失败')}
                        </p>
                    )}
                    {preview ? (
                        <div className="flex gap-2">
                            <Button variant="secondary" disabled={busy} onClick={() => setPreview(false)}>
                                {c('Editar', 'Edit', '修改')}
                            </Button>
                            <Button block loading={busy} disabled={!user && storageError} onClick={submit}>
                                {!user
                                    ? c('Entrar y continuar', 'Sign in to continue', '登录后继续')
                                    : c('Enviar a revisión', 'Submit for review', '提交审核')}
                            </Button>
                        </div>
                    ) : (
                        <>
                            <p role="status" className="text-center text-xs text-gray-600 empty:hidden">
                                {details ? !hasCoords(place) && c('Elige una zona para continuar', 'Select an area to continue', '请选择商品大致区域')
                                    : !analyzing && !processing && missing}
                            </p>
                            <div className="flex gap-2">
                                {details && <Button variant="secondary" onClick={() => setDetails(false)}>
                                    {c('Atrás', 'Back', '上一步')}
                                </Button>}
                                <Button
                                    block
                                    icon={<ArrowRight size={18} />}
                                    disabled={processing || (details ? !valid : !!missing)}
                                    onClick={() => {
                                        job.current++;
                                        setAnalyzing(false);
                                        if (details) setPreview(true);
                                        else setDetails(true);
                                    }}
                                >
                                    {details ? c('Vista previa', 'Preview', '预览商品') : c('Continuar', 'Continue', '下一步')}
                                </Button>
                            </div>
                        </>
                    )}
                </div>
            }
        >
            {preview ? (
                <div className="space-y-4 break-words">
                    <div className="flex gap-3 overflow-x-auto">
                        {photos.map((src, i) => (
                            <img
                                key={i}
                                src={src}
                                className="w-52 h-52 rounded-2xl object-contain bg-gray-50"
                                alt=""
                            />
                        ))}
                    </div>
                    <h2 className="text-xl font-bold">{title}</h2>
                    <strong>
                        {currency} {price}
                    </strong>
                    <p>
                        {t(categoryLabelKey(category))} · {t('condition.' + condition)} ·{' '}
                        {t('delivery.' + delivery)}
                    </p>
                    <p>{place?.label}</p>
                    <p className="whitespace-pre-wrap">{description}</p>
                    <SellerFeeHint price={price} currency={currency} />
                    <p className="text-xs text-gray-500">{t('modal.policy_hint')}</p>
                </div>
            ) : (
                <div className="space-y-4">
                    {!details && <>
                    <input hidden type="file" accept="image/*" multiple ref={file} onChange={selectFiles} />
                    <input
                        hidden
                        type="file"
                        accept="image/*"
                        capture="environment"
                        ref={camera}
                        onChange={selectFiles}
                    />
                    {!photos.length ? (
                        <div className="p-5 bg-brand-50 rounded-2xl text-center space-y-4">
                            <p className="inline-flex items-center gap-1.5 text-lg font-extrabold tracking-tight text-brand-800">
                                <Sparkles size={19} />{c('Completar con IA', 'AI autofill', 'AI 识别填表')}
                            </p>
                            <p className="text-xs">
                                {user
                                    ? c(
                                          'Añade hasta 5 fotos para sugerir título, precio y descripción.',
                                          'Add up to 5 photos for a suggested title, price and description.',
                                          '最多 5 张照片，自动生成标题、参考价和描述。',
                                      )
                                    : c(
                                          'Hasta 5 fotos. Inicia sesión para usar la IA.',
                                          'Up to 5 photos. Sign in to use AI.',
                                          '最多 5 张照片，登录后识别标题、价格和描述。',
                                      )}
                            </p>
                            <div className="flex gap-2 flex-wrap justify-center">
                                <Button loading={processing} icon={<Camera size={20} />} onClick={take}>
                                    {t('modal.take_photo')}
                                </Button>
                                <Button
                                    variant="secondary"
                                    icon={<Images size={20} />}
                                    disabled={processing}
                                    onClick={() => file.current?.click()}
                                >
                                    {t('modal.from_gallery')}
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                            {photos.map((src, i) => (
                                <div key={i} className="relative">
                                    <button
                                        className="w-full"
                                        disabled={processing}
                                        aria-label={t('modal.cover')}
                                        onClick={() =>
                                            change({ photos: [src, ...photos.filter((_, j) => i !== j)] })
                                        }
                                    >
                                        <img
                                            src={src}
                                            alt=""
                                            className="w-full aspect-square rounded-xl object-cover"
                                        />
                                    </button>
                                    {i === 0 && (
                                        <span className="absolute bottom-2 left-1 text-white text-xs rounded-full bg-brand-700 px-2 pointer-events-none">
                                            {t('modal.cover')}
                                        </span>
                                    )}
                                    <button
                                        disabled={processing}
                                        className="absolute top-0 right-0 w-11 h-11 grid place-items-center text-white"
                                        aria-label={c('Quitar foto', 'Remove photo', '删除图片')}
                                        onClick={() => {
                                            job.current++;
                                            setAnalyzing(false);
                                            change({ photos: photos.filter((_, j) => i !== j) });
                                        }}
                                    >
                                        <X className="bg-black/60 rounded-full p-1" size={26} />
                                    </button>
                                </div>
                            ))}
                            {photos.length < 5 && (
                                <button
                                    disabled={processing}
                                    className="grid place-items-center bg-gray-100 rounded-xl aspect-square"
                                    aria-label={t('modal.from_gallery')}
                                    onClick={() => file.current?.click()}
                                >
                                    <Plus />
                                </button>
                            )}
                        </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600 empty:hidden">
                        {analyzing ? (
                            <>
                                <span role="status" className="inline-flex items-center gap-2 text-brand-700 font-bold min-h-11"><Sparkles size={17} className="animate-pulse" />{t('modal.analyzing')}</span>
                                <button className="min-h-11 font-semibold" onClick={() => { job.current++; setAnalyzing(false); }}>{c('Cancelar', 'Cancel', '取消')}</button>
                            </>
                        ) : (
                            photos.length > 0 && (
                                <button
                                    className="font-semibold text-brand-700 min-h-11"
                                    onClick={() => (user ? analyze(photos, note) : onSignIn())}
                                >
                                    <Sparkles size={15} className="inline mr-1" />
                                    {!user
                                        ? c('Entrar para usar IA', 'Sign in to use AI', '登录后智能填写')
                                        : generated
                                          ? c('Completar campos vacíos', 'Fill empty fields', '补全空白项')
                                          : c('Usar IA', 'Use AI', '智能填写')}
                                </button>
                            )
                        )}
                        {(photos.length > 0 || title) && (
                            <button
                                className="ml-auto min-h-11"
                                disabled={processing}
                                onClick={() => setDiscard(true)}
                            >
                                {c('Borrar borrador', 'Delete draft', '删除草稿')}
                            </button>
                        )}
                    </div>
                    {generated && <p role="status" className="text-sm text-brand-700 font-medium">
                        {c('Revisa los datos sugeridos por la IA.', 'Check the AI suggestions before continuing.', 'AI 已填写建议，请核对价格、标题和描述。')}
                    </p>}
                    <div className="bg-gray-50 rounded-2xl px-3 py-2">
                        <p className="text-xs font-semibold text-gray-500">{c('Nota opcional', 'Optional note', '补充说明（选填）')}</p>
                        <div className="flex items-center">
                            <input
                                className="min-w-0 flex-1 bg-transparent text-base"
                                placeholder={c(
                                    'Sellado, $135, en persona',
                                    'Sealed, $135, pickup',
                                    '未拆封，135 比索，面交',
                                )}
                                maxLength={500}
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                            />
                            <Dictate onText={setNote} />
                        </div>
                        {note.trim() ? (
                            <Button size="sm" onClick={applyNote}>
                                {c('Añadir detalles', 'Apply note', '应用补充说明')}
                            </Button>
                        ) : undo ? (
                            <button
                                className="text-brand-700"
                                onClick={() => {
                                    set(undo);
                                    setUndo(null);
                                }}
                            >
                                {c('Deshacer', 'Undo', '撤销')}
                            </button>
                        ) : null}
                    </div>
                    <label className={label}>
                        {t('modal.label.title')}
                        <input
                            className={inputClass}
                            maxLength={200}
                            value={title}
                            onChange={(e) => change({ title: e.target.value })}
                        />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                        <label className={label}>
                            {t('modal.label.price')} · {currency}
                            <input
                                className={inputClass}
                                inputMode="decimal"
                                type="number"
                                step="0.01"
                                value={price}
                                onChange={(e) => change({ price: e.target.value })}
                            />
                        </label>
                        <label className={label}>
                            {c('Estado', 'Condition', '成色')}
                            <select
                                className={inputClass}
                                value={condition}
                                onChange={(e) => change({ condition: e.target.value as Draft['condition'] })}
                            >
                                <option value="">{c('Elige', 'Select', '请选择')}</option>
                                <option value="used">{t('condition.used')}</option>
                                <option value="new">{t('condition.new')}</option>
                            </select>
                        </label>
                    </div>
                    </>}
                    {details && <>
                    <SellerFeeHint price={price} currency={currency} />
                    <label className={label}>
                        {t('modal.label.delivery')}
                        <select
                            className={inputClass}
                            value={delivery}
                            onChange={(e) => change({ delivery: e.target.value as DeliveryType })}
                        >
                            {Object.values(DeliveryType)
                                .filter((d) => currency === 'MXN' || d === 'meetup')
                                .map((d) => (
                                    <option key={d} value={d}>
                                        {t('delivery.' + d)}
                                    </option>
                                ))}
                        </select>
                    </label>
                    <div className="space-y-2">
                        <p className="text-sm font-semibold">
                            {c('Zona aproximada', 'Approximate area', '商品大致区域')}
                        </p>
                        {!place && userLocation && (
                            <Button
                                variant="subtle"
                                onClick={() =>
                                    change({
                                        place: {
                                            lat: userLocation.latitude,
                                            lng: userLocation.longitude,
                                            label: c('Zona de búsqueda', 'Search area', '当前搜索区域'),
                                        },
                                    })
                                }
                            >
                                {c('Usar zona de búsqueda', 'Use search area', '使用当前搜索区域')}
                            </Button>
                        )}
                        <PlacePicker
                            requirePin
                            value={place}
                            onChange={(p) => change({ place: p })}
                            country={user?.country?.toLowerCase()}
                        />
                    </div>
                    <label className={label}>
                        {t('modal.label.category')}
                        <select
                            className={inputClass}
                            value={category}
                            onChange={(e) => change({ category: e.target.value as Category })}
                        >
                            {CATEGORIES.map((k) => (
                                <option key={k} value={k}>
                                    {t(categoryLabelKey(k))}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={label}>
                        {t('modal.label.desc')}
                        <textarea
                            className={inputClass}
                            rows={4}
                            maxLength={5000}
                            value={description}
                            placeholder={t('modal.ph.desc')}
                            onChange={(e) => change({ description: e.target.value })}
                        />
                    </label>
                    </>}
                    {!storageError && draft !== empty && (
                        <p className="text-xs text-gray-600">
                            <Check size={14} className="inline" />{' '}
                            {c(
                                'Borrador guardado en este dispositivo',
                                'Draft saved on this device',
                                '草稿已保存在本机',
                            )}
                        </p>
                    )}
                </div>
            )}
        </Sheet>
        <ConfirmSheet
            open={discard}
            onClose={() => setDiscard(false)}
            onConfirm={() => { clear(); setDiscard(false); }}
            destructive
            title={c('¿Borrar borrador?', 'Delete draft?', '删除本机草稿？')}
            description={c('Se quitarán las fotos y los datos de este borrador.', 'This removes the photos and details in this draft.', '将清除这份草稿里的照片和商品信息。')}
            confirmLabel={c('Borrar', 'Delete', '删除')}
            cancelLabel={c('Cancelar', 'Cancel', '取消')}
        />
        </>
    );
}
