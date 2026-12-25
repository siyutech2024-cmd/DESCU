import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Camera, Check, Images, Plus, Trash2, X } from 'lucide-react';
import { Category, DeliveryType, type Coordinates, type User } from '@/types';
import { useCopy } from '@/i18n/useCopy';
import { useCamera } from '@/lib/useCamera';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { notify } from '@/lib/toast';
import { compressImage, getFullDataUrl } from '@/services/utils';
import { uploadProductImage } from '@/services/supabase';
import { currencyForCountry } from '../../../api/_lib/domain/markets';
import { PlacePicker } from '@/features/location/PlacePicker';
import { hasCoords } from '@/features/location/places';
import { parseIntent } from '@/features/discovery/intent';
import type { SellSeed } from '@/features/composer/Composer';
import { draftKey } from '@/features/products/listingDraft';
import { checkUsedPrice, readPhotos, type ListingName, type ListingWorth } from '@/features/products/analyzeApi';
import { CATEGORIES, categoryLabelKey, normalizeCategory } from '@/features/products/categories';
import { photoRatio } from '@/features/products/photoRatio';
import type { ApiProduct } from '@/features/products/productMapper';
import type { NewProductInput } from '@/features/products/useCreateProduct';
import { DeliveryChoice, parcelMissing } from '@/features/products/components/DeliveryChoice';
import { SellerFeeHint } from '@/features/products/components/SellerFeeHint';
import { AssistantForm } from '@/features/assistant/AssistantForm';
import { saveAssistant, useAssistants } from '@/features/assistant/useAssistants';
import { Dictate } from '@/components/Dictate';
import { ConfirmSheet, Sheet } from '@/components/ui/Sheet';
import { Choices, Sentence } from '@/components/ui/Sentence';
import { AgentLine, Button, ChoiceChip, Field, IconButton, Segmented, inputClass } from '@/components/ui/primitives';
import { byHand, draftIsEmpty, emptyDraft, forOtherThing, isMine, isOtherThing, loadDraft, photosKey, pricingKey, readFromThese, readingKey, renamed, splitSaid, storeDraft, validPrice, withoutPhoto, wroteAboutThese, type Draft, type Grade } from './draft';
import { PricePlot } from './PricePlot';
import { adjustRange, factorAmount, priceFor, startingFloor, type Pace } from './priceAdvice';
import type { SellStep, SellSteps } from './useSellSteps';

const MAX_PHOTOS = 5;
/** Photo analyses that start by themselves; after that the seller asks for them. */
const AUTO_ANALYSES = 6;
/** Most photos are named by then; for the others a second look is on its way. */
const TRICKY_MS = 6500;
interface SellFlowProps {
    user: User | null;
    /** What the person already said or photographed before opening the flow. */
    seed: SellSeed | null;
    steps: SellSteps;
    onSignIn: () => void;
    onCreate: (input: NewProductInput) => Promise<ApiProduct | undefined>;
    origin: Coordinates | null;
}

const imageSize = (src: string): Promise<{ width: number; height: number } | undefined> =>
    new Promise(resolve => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => resolve(undefined);
        img.src = src;
    });

const h1 = 'text-[27px] font-semibold leading-[38px] tracking-[-0.015em] text-gray-900 md:text-[34px] md:leading-[46px]';

/** From a photo to a published listing: what it is, what it is worth used, how to hand it over, who answers. */
export const SellFlow: React.FC<SellFlowProps> = ({ user, seed, steps, onSignIn, onCreate, origin }) => {
    const c = useCopy();
    const { t, language } = useLanguage();
    const { formatCurrency } = useRegion();
    const currency = currencyForCountry(user?.country || 'MX');
    const money = useCallback((n: number) => formatCurrency(n, currency), [formatCurrency, currency]);
    const { available: canDelegate, remember } = useAssistants(user?.id);

    const [key] = useState(() => draftKey(user?.id));
    const [draft, setDraft] = useState<Draft>(() => loadDraft(key));
    const step = steps.step;
    const [kept, setKept] = useState(true);
    const [asking, setAsking] = useState<'discard' | 'other' | null>(null);
    const [analyzing, setAnalyzing] = useState(false);
    const [failed, setFailed] = useState(false);
    const [pricing, setPricing] = useState(false);
    const [reading, setReading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [typing, setTyping] = useState(false);
    const phone = useMediaQuery('(pointer: coarse)');

    /** It was already here when the flow opened: started some other time, or before signing in. */
    const [resumed, setResumed] = useState(() => !draftIsEmpty(draft));
    const job = useRef(0);
    const textJob = useRef(0);
    const priceJob = useRef(0);
    const analyses = useRef(0);
    /** What was looked at last (readingKey), and how long to wait before looking again. */
    const [looked, setLooked] = useState('');
    const calm = useRef(0);
    const uploaded = useRef(new Map<string, string>());
    const gallery = useRef<HTMLInputElement>(null);
    const camera = useRef<HTMLInputElement>(null);
    const latest = useRef(draft);
    latest.current = draft;
    const stepNow = useRef(step);
    stepNow.current = step;

    useEffect(() => { if (step !== 'done') setKept(storeDraft(key, draft)); }, [key, draft, step]);
    // A link to a later step, or the back button after publishing: there is nothing to continue.
    const lost = step !== 'photos' && step !== 'done' && draftIsEmpty(draft);
    const { leave } = steps;
    useEffect(() => {
        if (lost) leave();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lost]);
    useEffect(() => () => { job.current++; textJob.current++; priceJob.current++; }, []);

    const patch = useCallback((p: Partial<Draft>) => setDraft(d => ({ ...d, ...p })), []);
    const change = (p: Partial<Draft>) => setDraft(d => byHand(d, p));
    const writeNote = (text: string) => change({ note: text });

    // ---------- What the photos show ----------

    const free = (d: Draft, k: keyof Draft) => !isMine(d, k);
    const applyName = (r: ListingName, from: Draft) => setDraft(d => {
        // Later on the seller has seen condition and delivery and agreed: they stay as they are.
        const here = stepNow.current === 'photos', other = isOtherThing(d, r.title);
        const next: Draft = {
            ...d,
            title: free(d, 'title') ? r.title.slice(0, 200) : d.title,
            // For a name given by hand too, when the assistant took it over: "Es un…", "Son unas…".
            said: r.said ?? '',
            maybe: free(d, 'title') || !readFromThese(d) ? r.maybe ?? [] : d.maybe,
            category: free(d, 'category') ? normalizeCategory(r.category) : d.category,
            grade: here && free(d, 'grade') && r.conditionGrade ? r.conditionGrade : d.grade,
            delivery: here && free(d, 'delivery') && currency === 'MXN' && r.suggestedDeliveryType ? (r.suggestedDeliveryType as DeliveryType) : d.delivery,
            ask: r.ask ?? '',
            readFrom: readingKey(from),
            looksLike: other ? r.title.slice(0, 200) : '',
            // Named before there was a photo: these are the ones it is about.
            about: d.about && !d.about.photos && !other ? { ...d.about, photos: photosKey(from.photos) } : d.about,
        };
        // The price of these photos is on its way, for the item as it is named now.
        return { ...next, pricedFor: pricingKey(next) };
    });
    const applyWorth = (r: ListingWorth) => setDraft(d => {
        const suggested = r.pricing ? priceFor(d.pace ?? 'fair', r.pricing) : Number(r.suggestedPrice) || 0;
        // The seller said a price in the note: that one stands.
        const dictated = /\d/.test(d.note) && Number(r.suggestedPrice) > 0 && r.suggestedPrice !== r.pricing?.mid;
        return {
            ...d,
            price: free(d, 'price') && (dictated || suggested > 0) ? String(dictated ? r.suggestedPrice : suggested) : d.price,
            pace: dictated ? null : d.pace,
            pricing: r.pricing ?? null,
            newPrice: r.newPrice ?? null,
            factors: (r.priceFactors ?? []).map(f => ({ ...f, on: f.seen })),
            photoTips: r.missingPhotos ?? [],
        };
    });

    /** Name first, then the price and the text while the seller reads it or moves on. */
    const analyze = async (from: Draft) => {
        const id = ++job.current, textId = ++textJob.current, priceId = ++priceJob.current;
        analyses.current++;
        setLooked(readingKey(from));
        setAnalyzing(true);
        setPricing(true);
        setFailed(false);
        const done = { name: false, worth: false };
        const finish = (part: 'name' | 'worth', ok: boolean) => {
            if (done[part]) return;
            done[part] = true;
            if (part === 'name' && id === job.current) { setFailed(!ok); setAnalyzing(false); }
            if (part !== 'worth' || priceId !== priceJob.current) return;
            setPricing(false);
            // A price that failed is worked out from the title when the seller goes on, or now if they already did.
            if (!ok && stepNow.current !== 'photos') void priceIt(latest.current);
        };
        const named = isMine(from, 'title') ? from.title.trim() : '';
        await readPhotos(from.photos, { language, note: from.note, currency, named, sure: !!named && wroteAboutThese(from) }, found => {
            if (found.part === 'text') {
                if (!found.failed && textId === textJob.current) setDraft(d => (free(d, 'description') ? { ...d, description: found.description.slice(0, 5000) } : d));
            } else if (found.part === 'worth') {
                if (!found.failed && priceId === priceJob.current) applyWorth(found);
                finish('worth', !found.failed);
            } else {
                if (!found.failed && id === job.current) applyName(found, from);
                finish('name', !found.failed);
            }
        }).catch(() => undefined);
        finish('name', false);
        finish('worth', false);
    };

    const stopReading = () => {
        job.current++;
        textJob.current++;
        priceJob.current++;
        setAnalyzing(false);
        setPricing(false);
        setFailed(false);
    };
    /** Text and price on the screen were read from other photos than these, or for another name. */
    const readingNow = readingKey(draft), unread = draft.photos.length > 0 && draft.readFrom !== readingNow;
    const willLook = step === 'photos' && !!user && unread && looked !== readingNow && analyses.current < AUTO_ANALYSES, looking = analyzing || willLook;
    // Every change of the photos is read again: whoever takes one away or brings another may be selling
    // something else. So is a corrected name: what was written about the wrong thing goes with it.
    useEffect(() => {
        if (!willLook || reading) return;
        const timer = setTimeout(() => void analyze(latest.current), calm.current);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [willLook, reading, readingNow]);
    const rename = (title: string, picked = false) => { calm.current = 0; setDraft(d => renamed(d, title, picked)); };
    const [tricky, setTricky] = useState(false);
    useEffect(() => {
        setTricky(false);
        if (!looking) return;
        const timer = setTimeout(() => setTricky(true), TRICKY_MS);
        return () => clearTimeout(timer);
    }, [looking, readingNow]);

    const addPhotos = async (files: File[]) => {
        setReading(true);
        calm.current = 0;
        const next = [...latest.current.photos];
        try {
            for (const f of files.slice(0, MAX_PHOTOS - next.length)) {
                next.push(await getFullDataUrl(await compressImage(f, 1200, 0.8, 220)));
                patch({ photos: [...next] });
            }
        } catch {
            notify.error(t('toast.upload_failed'));
        } finally {
            setReading(false);
        }
    };
    const removePhoto = (index: number) => {
        stopReading();
        // Several taken away one after the other are read once.
        calm.current = 700;
        // Nothing is left of what was looked at; the same photo again is read again.
        if (draft.photos.length === 1) { setResumed(false); setLooked(''); analyses.current = 0; }
        setDraft(d => withoutPhoto(d, index));
    };

    const openCamera = useCamera();
    const takePhoto = () => openCamera(camera.current);
    const fromInput = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = '';
        if (files.length) void addPhotos(files);
    };

    const startOver = () => {
        stopReading();
        analyses.current = 0;
        setLooked('');
        uploaded.current.clear();
        setResumed(false);
        setDraft(emptyDraft);
        latest.current = emptyDraft;
    };

    const applySeed = (s: SellSeed) => {
        if (s.pace) patch({ pace: s.pace });
        if (s.title) change({ title: s.title });
        if (s.price) change({ price: String(s.price), pace: null });
        if (s.photos?.length) void addPhotos(s.photos);
    };
    const seeded = useRef(false);
    useEffect(() => {
        if (!seed || seeded.current) return;
        seeded.current = true;
        // A new photo or name while another listing is half done: ask which one this is about.
        if ((seed.photos?.length || seed.title || seed.price) && !draftIsEmpty(latest.current)) setAsking('other');
        else applySeed(seed);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [seed]);

    /** Without the AI (or signed out) the note still ends up in the listing. */
    const applyNote = () => {
        const note = draft.note.trim();
        if (!note) return;
        if (user && draft.photos.length > 0) { void analyze({ ...draft, note }); return; }
        const said = parseIntent(note);
        const amount = said.max_price || Number(note.match(/(\d[\d,]*)\s*(?:pesos|mxn|比索|元)/i)?.[1]?.replace(/,/g, ''));
        change({
            description: [draft.description, note].filter(Boolean).join(' ').slice(0, 5000),
            note: '',
            ...(!draft.price && amount > 0 ? { price: String(amount), pace: null } : {}),
        });
    };

    // ---------- What it is worth used ----------

    const range = useMemo(() => (draft.pricing ? adjustRange(draft.pricing, draft.factors, currency) : null), [draft.pricing, draft.factors, currency]);
    /** A price for how fast it should go is still the assistant's: it follows when the item turns out to be another one. */
    const setPace = (pace: Pace) => { if (range) setDraft(d => ({ ...d, pace, price: String(priceFor(pace, range)), mine: d.mine.filter(k => k !== 'price') })); };
    const toggleFactor = (index: number) => {
        if (!draft.pricing) return;
        const factors = draft.factors.map((f, i) => (i === index ? { ...f, on: !f.on } : f));
        patch({ factors, ...(draft.pace ? { price: String(priceFor(draft.pace, adjustRange(draft.pricing, factors, currency))) } : {}) });
    };

    const priceIt = async (d: Draft) => {
        const id = ++priceJob.current;
        setPricing(true);
        try {
            const r = await checkUsedPrice({ title: d.title.trim(), conditionGrade: d.grade || undefined, currency });
            if (id !== priceJob.current) return;
            setDraft(now => ({
                ...now,
                pricing: r.pricing,
                newPrice: r.newPrice ?? now.newPrice,
                pricedFor: pricingKey(d),
                factors: r.pricing ? [] : now.factors,
                price: r.pricing && (now.pace || !now.price) ? String(priceFor(now.pace ?? 'fair', r.pricing)) : now.price,
                pace: now.pace ?? (now.price ? null : 'fair'),
            }));
        } catch {
            if (id === priceJob.current) patch({ pricedFor: pricingKey(d) });
        } finally {
            if (id === priceJob.current) setPricing(false);
        }
    };

    // ---------- Moving through the steps ----------

    const order: SellStep[] = ['photos', 'price', 'delivery', ...(canDelegate ? ['help' as const] : []), 'preview'];
    const position = order.indexOf(step);
    const back = steps.back;
    const next = () => steps.go(order[position + 1]);
    const top = useRef<HTMLDivElement>(null);
    useEffect(() => { top.current?.scrollIntoView({ block: 'start' }); }, [step]);

    // While a new one is being worked out, the old price is the price of something else.
    const waiting = pricing && !isMine(draft, 'price'), priced = validPrice(draft.price) && !waiting;
    const price = priced ? Number(draft.price) : 0;
    const missing = step === 'photos'
        ? (!draft.photos.length ? c('Falta una foto.', 'Add a photo.', '还差一张照片。')
            : !draft.title.trim() ? c('Toca lo rosa y dime qué es.', 'Tap the pink words and tell me what it is.', '点粉色的字，告诉我这是什么。')
            : !draft.grade ? c('¿En qué estado está?', 'What condition is it in?', '成色怎么样？') : '')
        : step === 'price' ? (priced ? '' : waiting ? c('Espera el precio o escribe el tuyo.', 'Wait for the price or type your own.', '等价格出来，或自己填。') : c('Escribe un precio.', 'Enter a price.', '请填写价格。'))
        : step === 'delivery' ? (currency === 'MXN' && parcelMissing(draft.delivery, draft.parcel) ? c('Falta el tamaño del paquete.', 'Choose the size of the parcel.', '还没选包裹大小。') : hasCoords(draft.place) ? '' : c('Falta la zona.', 'Choose the area.', '还没选区域。'))
        : step === 'preview' && !draft.title.trim() ? c('Falta el título.', 'Add a title.', '还没有标题。') : '';

    const leavePhotos = () => {
        if (willLook) void analyze(draft);
        // Named or graded differently from what the photos were priced for, or never priced. While the photos are
        // being read for the name on the screen, the price is on its way.
        else if (user && !analyzing && (draft.pricedFor !== pricingKey(draft) || (!draft.pricing && !pricing))) void priceIt(draft);
        next();
    };

    const grades: { value: Grade; label: string }[] = [
        { value: 'new', label: c('nuevo, sin usar', 'new, never used', '全新未用') },
        { value: 'like_new', label: c('como nuevo', 'like new', '几乎全新') },
        { value: 'good', label: c('en buen estado', 'in good condition', '状态良好') },
        { value: 'fair', label: c('con detalles', 'with some wear', '有瑕疵') },
    ];
    const gradeName = grades.find(g => g.value === draft.grade)?.label ?? '';
    // "Es un sillón…", "Son unos audífonos…"; a title typed by hand follows a plain "Es".
    const [saysWhat, what] = splitSaid(draft.said, draft.title) ?? [c('Es ', 'It’s ', '这是'), draft.title];
    const conditionText = draft.grade === 'like_new' ? c('Estado: como nuevo.', 'Condition: like new.', '成色：几乎全新。')
        : draft.grade === 'good' ? c('Estado: bueno.', 'Condition: good.', '成色：状态良好。')
        : draft.grade === 'fair' ? c('Estado: usado, con detalles.', 'Condition: used, with some wear.', '成色：有瑕疵。') : '';
    // Buyers see "used"; how used it is goes into the text, once.
    const fullDescription = conditionText && !/^(?:Estado|Condition|成色)\s*[:：]/m.test(draft.description)
        ? [draft.description.trim(), conditionText].filter(Boolean).join('\n\n')
        : draft.description.trim();

    const publish = async () => {
        if (busy || !priced || !hasCoords(draft.place) || !draft.grade || !draft.photos.length) return;
        if (!user) { onSignIn(); return; }
        setBusy(true);
        try {
            const images: string[] = [];
            for (const photo of draft.photos) {
                let url = uploaded.current.get(photo);
                if (!url) {
                    const blob = await (await fetch(photo)).blob();
                    const stored = await uploadProductImage(new File([blob], blob.type === 'image/webp' ? 'photo.webp' : 'photo.jpg', { type: blob.type }), await imageSize(photo));
                    if (!stored) throw new Error(t('toast.upload_failed'));
                    url = stored;
                    uploaded.current.set(photo, stored);
                }
                images.push(url);
            }
            const created = await onCreate({
                seller: user, title: draft.title.trim(), price, currency, images, description: fullDescription,
                condition: draft.grade === 'new' ? 'new' : 'used', category: draft.category, deliveryType: draft.delivery, parcel: draft.delivery === DeliveryType.Meetup ? null : draft.parcel,
                location: { latitude: Number(draft.place.lat.toFixed(2)), longitude: Number(draft.place.lng.toFixed(2)) }, locationName: '',
            });
            if (!created) return; // the reason was already shown
            if (draft.assistant.enabled && canDelegate) {
                const settings = { enabled: true, floorPrice: draft.assistant.negotiate ? Math.min(price, draft.assistant.floor ?? startingFloor(price, currency)) : null, answerQuestions: draft.assistant.answer, negotiate: draft.assistant.negotiate, meetupNote: draft.assistant.meetup.trim() };
                await saveAssistant(created.id, settings).then(() => remember(created.id, settings)).catch(() =>
                    notify.info(c('Tu anuncio está listo, pero el asistente no se activó. Actívalo en Mis ventas.', "Your listing is in, but the assistant wasn't switched on. You can do it in My listings.", '商品已提交，但助理没有开启，可以在"我在卖的"里打开。')));
            }
            storeDraft(key, emptyDraft);
            steps.replace('done');
        } catch (err) {
            notify.fromError(err, t('toast.product_publish_failed'));
        } finally {
            setBusy(false);
        }
    };

    // ---------- Screens ----------

    const inputs = (
        <>
            <input ref={gallery} type="file" accept="image/*" multiple className="hidden" tabIndex={-1} aria-hidden="true" onChange={fromInput} />
            <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" tabIndex={-1} aria-hidden="true" onChange={fromInput} />
        </>
    );

    const busyLine = (text: string) => (
        <div className="flex min-h-11 items-center justify-between gap-3">
            <AgentLine className="animate-pulse !text-[15px]">{text}</AgentLine>
            <Button size="sm" variant="ghost" onClick={() => { stopReading(); setLooked(readingNow); }}>{t('chat.cancel')}</Button>
        </div>
    );
    /** The assistant's own name for it, with others it thought of. */
    const doubt = !!user && !failed && !unread && draft.maybe.length > 0 && !isMine(draft, 'title');
    /** What the person wrote is about these photos after all: text and price follow the name they gave. */
    const keepMine = () => {
        setLooked('');
        analyses.current = 0;
        calm.current = 0;
        setDraft(d => ({ ...d, looksLike: '', about: { photos: photosKey(d.photos), title: d.title.trim() }, readFrom: isMine(d, 'title') ? '' : d.readFrom }));
    };

    const photosStep = draft.photos.length === 0 ? (
        <div className="flex min-h-[52dvh] flex-col justify-center">
            <h1 id="sell-title" className="text-[34px] font-semibold leading-[44px] tracking-[-0.02em] md:text-[48px] md:leading-[60px]">
                {draft.title ? c(`Una foto de ${draft.title}.`, `A photo of ${draft.title}.`, `拍一张${draft.title}的照片。`) : c('¿Qué vendes?', 'What are you selling?', '你想卖什么？')}
            </h1>
            <p className="mt-2 max-w-md text-[17px] leading-[26px] text-gray-600">
                {phone
                    ? c('Tómale una foto. Yo escribo el anuncio y te digo en cuánto se vende usado.', 'Take a photo. I write the listing and tell you what it sells for used.', '拍张照，我来写商品介绍，并告诉你二手能卖多少钱。')
                    : c('Sube una foto, o arrástrala aquí. Yo escribo el anuncio y te digo en cuánto se vende usado.', 'Upload a photo, or drop it here. I write the listing and tell you what it sells for used.', '上传或拖入一张照片，我来写商品介绍，并告诉你二手能卖多少钱。')}
            </p>
            <div className="mt-7 flex max-w-md flex-col gap-2.5 sm:flex-row">
                {phone && <Button size="lg" className="sm:flex-1" loading={reading} icon={<Camera size={20} />} onClick={takePhoto} data-autofocus>{t('modal.take_photo')}</Button>}
                <Button size="lg" variant={phone ? 'secondary' : 'primary'} className="sm:flex-1" loading={!phone && reading} disabled={reading} icon={<Images size={20} />} onClick={() => gallery.current?.click()}>{c('Elegir fotos', 'Choose photos', '选照片')}</Button>
            </div>
            <p className="mt-3 text-[13px] text-gray-500">{c('Hasta 5 fotos. La primera es la portada.', 'Up to 5 photos. The first one is the cover.', '最多 5 张，第一张是封面。')}</p>
            {!draftIsEmpty(draft) && !reading && <div className="mt-6"><Button size="sm" variant="secondary" onClick={startOver}>{c('Vender otra cosa', 'Sell something else', '卖别的')}</Button></div>}
        </div>
    ) : (
        <>
            {resumed && (
                <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="min-w-0 text-[15px] text-gray-600">{c('Este quedó a medias.', 'Unfinished listing.', '这个商品上次没发完。')}</p>
                    <Button size="sm" variant="secondary" className="flex-shrink-0" onClick={() => setAsking('discard')}>{c('Vender otra cosa', 'Sell something else', '卖别的')}</Button>
                </div>
            )}
            <div className="relative overflow-hidden rounded-[28px] bg-gray-100">
                <img src={draft.photos[0]} alt="" className="mx-auto h-[min(38dvh,340px)] w-full object-contain" />
            </div>
            <ul className="mt-2.5 grid grid-cols-5 gap-2">
                {draft.photos.map((src, i) => (
                    <li key={src.slice(-40) + i} className="relative">
                        <button type="button" disabled={reading} aria-label={i === 0 ? t('modal.cover') : c('Usar como portada', 'Use as cover', '设为封面')} onClick={() => patch({ photos: [src, ...draft.photos.filter((_, j) => j !== i)] })} className={`block aspect-square w-full overflow-hidden rounded-2xl border-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${i === 0 ? 'border-gray-900' : 'border-transparent'}`}>
                            <img src={src} alt="" className="h-full w-full object-cover" />
                        </button>
                        <button type="button" disabled={reading} aria-label={c('Quitar foto', 'Remove photo', '删除照片')} onClick={() => removePhoto(i)} className="absolute -right-1.5 -top-1.5 grid h-9 w-9 place-items-center focus:outline-none">
                            <span className="grid h-6 w-6 place-items-center rounded-full bg-gray-900 text-white"><X size={14} strokeWidth={2.5} /></span>
                        </button>
                    </li>
                ))}
                {draft.photos.length < MAX_PHOTOS && (
                    <li>
                        <button type="button" disabled={reading} aria-label={t('modal.from_gallery')} onClick={() => gallery.current?.click()} className="grid aspect-square w-full place-items-center rounded-2xl bg-gray-100 text-gray-900 transition-colors hover:bg-gray-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                            <Plus size={22} />
                        </button>
                    </li>
                )}
            </ul>

            <div className="mt-6" aria-live="polite">
                {looking && !isMine(draft, 'title') ? busyLine(tricky ? c('Esta está difícil, la miro con más calma…', 'This one is tricky, taking a closer look…', '这张有点难认，再仔细看看…') : c('Estoy viendo tus fotos…', 'Looking at your photos…', '正在看你的照片…')) : (
                    <>
                        <Sentence
                            size="md"
                            words={{
                                title: {
                                    text: what || c('…¿qué?', '…what?', '……什么？'),
                                    label: c('Qué es', 'What it is', '是什么'),
                                    panel: close => <Choices<string> options={draft.maybe.map(name => ({ value: name, label: name }))} value={undefined} onPick={name => { rename(name, true); close(); }} custom={{ placeholder: c('Marca, modelo, tamaño…', 'Brand, model, size…', '品牌、型号、尺寸…'), submitLabel: c('Listo', 'Done', '好了'), initial: draft.title, maxLength: 200, onSubmit: name => { if (name !== draft.title.trim()) rename(name); close(); } }} />,
                                },
                                grade: {
                                    text: gradeName || (draft.title ? c('¿en qué estado?', 'in what condition?', '成色怎样？') : c('¿En qué estado?', 'In what condition?', '成色怎样？')),
                                    label: c('Estado', 'Condition', '成色'),
                                    panel: close => <Choices options={grades} value={draft.grade || undefined} onPick={grade => { change({ grade }); close(); }} />,
                                },
                            }}
                            render={w => {
                                // A word that is still a question brings its own punctuation.
                                const and = draft.title ? c(', ', ', ', '，') : c(' ', ' ', '');
                                const end = gradeName ? c('.', '.', '。') : '';
                                return <>{saysWhat}{w('title')}{and}{w('grade')}{end}</>;
                            }}
                        />
                        {looking ? busyLine(c('Escribo el texto y calculo el precio con ese nombre…', 'Writing the text and working out the price for that name…', '正在按这个名字写介绍、算价格…')) : doubt ? (
                            <div className="mt-3">
                                <AgentLine>{c('No estoy seguro. También puede ser:', 'I’m not sure. It could also be:', '我拿不准，也可能是：')}</AgentLine>
                                <div className="mt-2.5 flex flex-wrap gap-2">{draft.maybe.map(name => <ChoiceChip key={name} selected={false} onClick={() => rename(name, true)}>{name}</ChoiceChip>)}</div>
                            </div>
                        ) : (
                            <p className="mt-1 text-sm text-gray-600">
                                {!user ? c('Entra y lo escribo yo. O toca lo rosa y hazlo a mano.', 'Sign in and I write it. Or tap the pink words and do it yourself.', '登录后我来写，或者点粉色的字自己填。')
                                    : failed ? (isMine(draft, 'title') ? c('No pude escribir el texto ni calcular el precio. Inténtalo otra vez o hazlo a mano.', "I couldn't write the text or work out the price. Try again or do it by hand.", '介绍和价格没写出来。再试一次，或者自己填。')
                                        : c('No pude leer las fotos. Toca lo rosa y escríbelo, o inténtalo otra vez.', "I couldn't read the photos. Tap the pink words to type it, or try again.", '照片没读出来。点粉色的字自己填，或者再试一次。'))
                                    : unread && draft.readFrom ? (readFromThese(draft) ? c('El texto y el precio todavía no van con el nuevo nombre.', 'The text and the price don’t go with the new name yet.', '介绍和价格还没跟上新名字。')
                                        : c('Cambiaste las fotos y esto es de antes.', 'The photos changed and this is from before.', '照片换过了，这里还是之前的内容。'))
                                    : c('Si me equivoqué, toca lo rosa y lo corriges.', 'If I got it wrong, tap the pink words to fix it.', '不对的话，点粉色的字就能改。')}
                            </p>
                        )}
                        {!user && <Button size="sm" className="mt-3" onClick={onSignIn}>{t('nav.login')}</Button>}
                        {user && !looking && (failed || unread) && <Button size="sm" variant="secondary" className="mt-3" onClick={() => analyze(draft)}>{failed || draft.readFrom ? c('Volver a mirar', 'Look again', '再看一次') : c('Que lo escriba la IA', 'Let the AI write it', '让 AI 来写')}</Button>}
                        {!looking && draft.looksLike && draft.about && (
                            <div role="status" className="mt-4 rounded-3xl bg-blush p-4">
                                <AgentLine>{c(`En la foto veo “${draft.looksLike}”, pero lo que escribiste es de “${draft.about.title}”. ¿Lo escribo de nuevo?`, `The photo shows “${draft.looksLike}”, but what you wrote is about “${draft.about.title}”. Shall I write it again?`, `照片里是“${draft.looksLike}”，你之前填的是“${draft.about.title}”。要按照片重写吗？`)}</AgentLine>
                                <div className="mt-3 flex flex-wrap gap-2.5">
                                    <Button size="sm" onClick={() => { setLooked(''); analyses.current = 0; calm.current = 0; setDraft(forOtherThing); }}>{c('Sí, de nuevo', 'Yes, again', '重写')}</Button>
                                    <Button size="sm" variant="secondary" onClick={keepMine}>{c('No, déjalo así', 'No, leave it', '不用')}</Button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>

            <div className="mt-7">
                <label htmlFor="sell-note" className="block text-base font-bold">{c('Cuéntame lo que no se ve', 'Tell me what the photos don’t show', '照片看不出来的，告诉我')}</label>
                <p id="sell-ask" className="mt-0.5 text-[15px] leading-[22px] text-gray-600">{(!unread && draft.ask) || c('Cuánto lo usaste, qué incluye, si tiene algún detalle.', 'How long you used it, what comes with it, any damage.', '用了多久、带什么配件、有没有坏的地方。')}</p>
                <div className="mt-2 flex items-center rounded-full bg-gray-100 pl-4 pr-1 focus-within:ring-2 focus-within:ring-brand-300">
                    <input
                        id="sell-note"
                        value={draft.note}
                        maxLength={500}
                        enterKeyHint="done"
                        aria-describedby="sell-ask"
                        onChange={e => writeNote(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); applyNote(); } }}
                        placeholder={c('Dilo o escríbelo', 'Say it or type it', '说一句，或打字')}
                        className="h-[52px] min-w-0 flex-1 bg-transparent text-base text-gray-900 placeholder-gray-600 outline-none"
                    />
                    <Dictate onText={writeNote} />
                </div>
                {draft.note.trim() && !looking && <Button size="sm" variant="agent" className="mt-2.5" onClick={applyNote}>{user ? c('Tenerlo en cuenta', 'Take it into account', '算进去') : c('Añadir al texto', 'Add to the text', '加到介绍里')}</Button>}
            </div>

            {!looking && !unread && draft.photoTips.length > 0 && draft.photos.length < MAX_PHOTOS && (
                <section className="mt-7">
                    <AgentLine>{c('Con estas fotos calculo mejor', 'With these photos I can price it better', '补上这些照片，我估得更准')}</AgentLine>
                    <ul className="mt-3 border-b border-gray-200">
                        {draft.photoTips.map(tip => (
                            <li key={tip.what} className="flex min-h-[66px] items-center gap-3 border-t border-gray-200 py-2">
                                <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold first-letter:uppercase">{tip.what}</span><span className="block text-[13px] text-gray-500 first-letter:uppercase">{tip.why}</span></span>
                                <Button size="sm" variant="subtle" onClick={() => (phone ? takePhoto() : gallery.current?.click())}>{phone ? c('Tomar', 'Take', '拍一张') : c('Subir', 'Upload', '上传')}</Button>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </>
    );

    const over = range && price > range.high * 1.05, under = range && price < range.low * 0.95;
    const expectation = !range ? ''
        : draft.pace === 'fast' ? c('Para venderlo en pocos días.', 'To sell it in a few days.', '几天内就能卖掉。')
        : draft.pace === 'patient' ? c('Puede tardar varias semanas.', 'It can take several weeks.', '可能要等几周。')
        : draft.pace === 'fair' ? (range && draft.pricing?.basis === 'sold' ? c('Lo justo: la mitad se vendió en más, la mitad en menos.', 'Fair: half sold for more, half for less.', '合理价：一半卖得更高，一半更低。') : c('Un precio justo para un usado.', 'A fair price for something used.', '二手的合理价。'))
        : over ? c('Más de lo normal: puede tardar en venderse.', 'Above the usual: it may take a while to sell.', '高于正常价，可能要等比较久。')
        : under ? c('Menos de lo normal: se irá rápido.', 'Below the usual: it will go fast.', '低于正常价，很快就会卖掉。')
        : c('Dentro de lo normal.', 'Within the usual range.', '在正常范围内。');
    const priceStep = (
        <>
            <label htmlFor="sell-price" className="block text-base font-semibold text-gray-600">{c('Pídelo en', 'Ask for', '标价')}</label>
            <h1 id="sell-title" className="sr-only">{c('Precio de segunda mano', 'Second-hand price', '二手价格')}</h1>
            <div className="flex items-baseline gap-1.5 border-b-2 border-gray-200 pb-1 focus-within:border-gray-900">
                <span className="text-[30px] font-bold tracking-[-0.02em] text-gray-900">{currency === 'MXN' ? 'MX$' : currency}</span>
                <input
                    id="sell-price"
                    inputMode="decimal"
                    autoComplete="off"
                    value={waiting ? '' : typing || !(Number(draft.price) >= 1000) ? draft.price : Number(draft.price).toLocaleString('en-US')}
                    onFocus={() => setTyping(true)}
                    onBlur={() => setTyping(false)}
                    onChange={e => change({ price: e.target.value.replace(/,/g, '').replace(/[^\d.]/g, '').slice(0, 11), pace: null })}
                    placeholder="0"
                    className="!text-[46px] h-[62px] w-full min-w-0 bg-transparent font-bold leading-none tracking-[-0.03em] text-gray-900 outline-none placeholder:text-gray-300"
                />
            </div>
            <p className="mt-2 min-h-[22px] text-[15px] leading-[22px] text-gray-600" aria-live="polite">{pricing ? '' : expectation}</p>

            {pricing ? (
                <AgentLine className="mt-5 animate-pulse !text-[15px]">{c('Buscando en cuánto se vende usado…', 'Checking what it sells for used…', '正在查二手成交价…')}</AgentLine>
            ) : range && draft.pricing ? (
                <>
                    <Segmented<Pace | 'own'>
                        className="mt-4"
                        label={c('Prisa por vender', 'How fast you want to sell', '多急着卖')}
                        value={draft.pace ?? 'own'}
                        onChange={p => { if (p !== 'own') setPace(p); }}
                        options={[{ value: 'fast', label: c('Rápido', 'Fast', '快卖') }, { value: 'fair', label: c('Justo', 'Fair', '合理') }, { value: 'patient', label: c('Sin prisa', 'No rush', '不急') }]}
                    />
                    <section className="mt-7">
                        <AgentLine>
                            {draft.pricing.basis === 'sold' ? c(`${draft.pricing.sample} usados parecidos ya se vendieron`, `${draft.pricing.sample} similar used ones have sold`, `已有 ${draft.pricing.sample} 件类似二手成交`)
                                : draft.pricing.basis === 'listed' ? c(`Lo comparé con ${draft.pricing.sample} usados parecidos en DESCU`, `Compared with ${draft.pricing.sample} similar used ones on DESCU`, `参考了 DESCU 上 ${draft.pricing.sample} 件类似二手`)
                                : c('Es un cálculo mío: aún no hay ventas parecidas en DESCU', 'This is my estimate: no similar sales on DESCU yet', '这是我的估算：DESCU 上还没有类似成交')}
                        </AgentLine>
                        {draft.pricing.points.length > 0
                            ? <div className="mt-2"><PricePlot pricing={draft.pricing} range={range} price={price} /></div>
                            : <p className="mt-1.5 text-[15px] leading-[22px]">{c(`Usado suele ir de ${money(range.low)} a ${money(range.high)}.`, `Used, it usually goes for ${money(range.low)} to ${money(range.high)}.`, `二手一般在 ${money(range.low)} 到 ${money(range.high)}。`)}</p>}
                    </section>
                    {draft.factors.length > 0 && (
                        <section className="mt-7">
                            <h2 className="text-base font-bold">{c('Lo que mueve tu precio', 'What moves your price', '影响价格的因素')}</h2>
                            <div className="mt-2 border-b border-gray-200">
                                {draft.factors.map((f, i) => {
                                    const amount = factorAmount(draft.pricing!, f, currency);
                                    return (
                                        <button key={f.label} type="button" aria-pressed={f.on} onClick={() => toggleFactor(i)} className="flex min-h-[52px] w-full items-center gap-3 border-t border-gray-200 py-2 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                                            <span className={`grid h-6 w-6 flex-shrink-0 place-items-center rounded-lg text-white ${f.on ? 'bg-brand-700' : 'border-2 border-gray-400 bg-white'}`}>{f.on && <Check size={16} strokeWidth={3} />}</span>
                                            <span className="min-w-0 flex-1 text-[15px] font-medium first-letter:uppercase">{f.label}</span>
                                            <span className={`text-[15px] font-bold ${f.on ? 'text-gray-900' : 'text-gray-500'}`}>{amount > 0 ? '+' : '−'}{money(Math.abs(amount))}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                    )}
                    <p className="mt-5 text-[13px] leading-[19px] text-gray-500">
                        {c('Uso precios de segunda mano, no los de tienda.', 'I use second-hand prices, not shop prices.', '参考的是二手价，不是商店价。')}
                        {draft.newPrice ? ' ' + c(`Nuevo cuesta unos ${money(draft.newPrice)}, solo como referencia.`, `New it costs about ${money(draft.newPrice)}, just for reference.`, `全新大约 ${money(draft.newPrice)}，仅供参考。`) : ''}
                    </p>
                </>
            ) : (
                <div className="mt-4 rounded-3xl bg-gray-100 p-4">
                    <p className="text-[15px] leading-[22px]">{user ? c('No encontré con qué compararlo. Pon el precio que te parezca bien.', "I couldn't find anything to compare it with. Set the price you think is right.", '没找到可以比较的，按你觉得合适的价填吧。') : c('Entra y te digo en cuánto se vende usado.', 'Sign in and I tell you what it sells for used.', '登录后我告诉你二手能卖多少。')}</p>
                    <Button size="sm" variant="secondary" className="mt-3" onClick={() => (user ? priceIt(draft) : onSignIn())}>{user ? c('Buscar otra vez', 'Check again', '再查一次') : t('nav.login')}</Button>
                </div>
            )}
            <SellerFeeHint price={priced ? draft.price : ''} currency={currency} className="mt-3" />
        </>
    );

    const deliveryStep = (
        <>
            <h1 id="sell-title" className={h1}>{c('¿Cómo lo entregas?', 'How do you hand it over?', '怎么交货？')}</h1>
            {currency === 'MXN'
                ? <div className="mt-3"><DeliveryChoice delivery={draft.delivery} parcel={draft.parcel} onChange={change} /></div>
                : <p className="mt-2 text-[15px] text-gray-600">{c('En persona. Los envíos solo funcionan en México.', 'In person. Shipping only works in Mexico.', '当面交易。邮寄目前只支持墨西哥。')}</p>}
            <h2 className="mt-8 text-base font-bold">{c('¿En qué zona está?', 'What area is it in?', '商品在哪个区域？')}</h2>
            <p className="mb-3 mt-0.5 text-sm text-gray-600">{c('Mostramos la zona aproximada, nunca tu dirección.', 'We show the rough area, never your address.', '只显示大概区域，不会显示你的地址。')}</p>
            {!draft.place && origin && (
                <Button variant="agent" block className="mb-3" onClick={() => change({ place: { lat: origin.latitude, lng: origin.longitude, label: c('La zona donde estoy buscando', 'The area I am browsing', '我正在浏览的区域') } })}>{c('Usar la zona donde estoy buscando', 'Use the area I am browsing', '用我正在浏览的区域')}</Button>
            )}
            <PlacePicker requirePin value={draft.place} onChange={place => change({ place })} country={user?.country?.toLowerCase()} />
        </>
    );

    const helpStep = (
        <AssistantForm
            price={price}
            currency={currency}
            value={{ floor: draft.assistant.floor ?? startingFloor(price, currency), negotiate: draft.assistant.negotiate, answer: draft.assistant.answer, meetup: draft.assistant.meetup }}
            onChange={v => patch({ assistant: { ...draft.assistant, ...v } })}
        />
    );
    const delegate = (enabled: boolean) => {
        patch({ assistant: { ...draft.assistant, enabled, floor: draft.assistant.floor ?? startingFloor(price, currency) } });
        next();
    };

    const previewStep = (
        <>
            <h1 id="sell-title" className={h1}>{c('Así lo verán.', 'This is how they will see it.', '别人看到的是这样。')}</h1>
            <div className="mt-4 grid grid-cols-2 items-start gap-3 md:max-w-md">
                <div className="min-w-0">
                    <img src={draft.photos[0]} alt="" className="w-full rounded-[20px] bg-gray-100 object-cover" style={{ aspectRatio: '1' }} onLoad={e => { const i = e.currentTarget; i.style.aspectRatio = String(photoRatio(`_${i.naturalWidth}x${i.naturalHeight}.jpg`)); }} />
                    <p className="mt-2 text-lg font-bold leading-tight">{money(price)}</p>
                    <p className="mt-0.5 line-clamp-2 break-words text-sm leading-[19px]">{draft.title}</p>
                    <p className="mt-0.5 text-[13px] text-gray-500">{c('Ahora', 'Now', '刚刚')}</p>
                </div>
                <div aria-hidden="true" className="flex flex-col gap-2.5 opacity-60"><span className="h-[120px] rounded-[20px] bg-gray-200" /><span className="h-3 w-3/5 rounded-full bg-gray-200" /><span className="h-[96px] rounded-[20px] bg-gray-100" /><span className="h-3 w-2/5 rounded-full bg-gray-100" /></div>
            </div>
            {draft.photos.length > 1 && (
                <section className="mt-6">
                    <AgentLine>{c('La portada es lo primero que miran. Elige la que muestre todo.', 'The cover is what people look at first. Pick one that shows the whole thing.', '封面最先被看到，选一张能看全的。')}</AgentLine>
                    <div role="group" aria-label={t('modal.cover')} className="mt-3 grid grid-cols-5 gap-2">
                        {draft.photos.map((src, i) => (
                            <button key={src.slice(-40) + i} type="button" aria-pressed={i === 0} aria-label={`${i + 1}/${draft.photos.length}`} onClick={() => patch({ photos: [src, ...draft.photos.filter((_, j) => j !== i)] })} className={`aspect-square overflow-hidden rounded-2xl border-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${i === 0 ? 'border-brand-600' : 'border-transparent'}`}><img src={src} alt="" className="h-full w-full object-cover" /></button>
                        ))}
                    </div>
                </section>
            )}
            <div className="mt-7 space-y-5">
                <Field label={t('modal.label.title')} htmlFor="sell-name"><input id="sell-name" value={draft.title} maxLength={200} onChange={e => change({ title: e.target.value })} className={inputClass} /></Field>
                <Field label={t('modal.label.desc')} htmlFor="sell-text" hint={conditionText && fullDescription !== draft.description.trim() ? c(`Al final añado: “${conditionText}”`, `At the end I add: “${conditionText}”`, `我会在最后加上“${conditionText}”`) : undefined}>
                    <textarea id="sell-text" rows={6} value={draft.description} maxLength={4800} onChange={e => change({ description: e.target.value })} placeholder={c('Medidas, tiempo de uso, qué incluye, por qué lo vendes', 'Size, how long you used it, what is included, why you sell it', '尺寸、用了多久、包含什么、为什么卖')} className={`${inputClass} resize-none`} />
                </Field>
                <Sentence
                    as="p"
                    size="sm"
                    words={{ category: { text: t(categoryLabelKey(draft.category)), label: t('modal.label.category'), panel: close => <Choices<Category> options={CATEGORIES.map(id => ({ value: id, label: t(categoryLabelKey(id)) }))} value={draft.category} onPick={category => { change({ category }); close(); }} /> } }}
                    render={w => (language === 'zh' ? <>放在{w('category')}分类。</> : language === 'en' ? <>It goes in {w('category')}.</> : <>Va en {w('category')}.</>)}
                />
                <p className="text-[13px] leading-[19px] text-gray-500">{t('modal.policy_hint')}</p>
            </div>
        </>
    );

    const doneStep = (
        <div className="flex min-h-[60dvh] flex-col justify-center">
            <h1 id="sell-title" className="text-[34px] font-semibold leading-[44px] tracking-[-0.02em] md:text-[48px] md:leading-[60px]">{c('Listo, ya lo tengo.', 'Done, I have it.', '好了，已收到。')}</h1>
            <p className="mt-2 max-w-md text-[17px] leading-[26px] text-gray-600">
                {c('Lo estoy revisando. Suele salir en unos minutos y te aviso cuando se vea.', 'I am checking it. It is usually live in a few minutes and I will tell you when it is.', '正在审核，一般几分钟就能上架，上架后我会通知你。')}
                {draft.assistant.enabled && canDelegate ? ' ' + c('Desde entonces contesto por ti.', 'From then on I answer for you.', '之后我来帮你回复。') : ''}
            </p>
            <div className="mt-7 flex max-w-md flex-col gap-2.5 sm:flex-row">
                <Button size="lg" className="sm:flex-1" onClick={() => steps.leave('/ventas')} data-autofocus>{c('Ver mis ventas', 'See my listings', '查看我在卖的')}</Button>
                <Button size="lg" variant="secondary" className="sm:flex-1" onClick={() => { startOver(); steps.first(); }}>{c('Vender otra cosa', 'Sell something else', '再卖一件')}</Button>
            </div>
        </div>
    );

    const footer = step === 'done' || (step === 'photos' && draft.photos.length === 0) ? undefined : (
        <div className="mx-auto w-full max-w-xl">
            {!kept && <p className="mb-2 text-[13px] font-semibold text-red-700">{c('No pude guardar el borrador en este dispositivo.', "I couldn't save the draft on this device.", '草稿没能保存在这台设备上。')}</p>}
            {missing && !looking && !reading && <p role="status" className="mb-2 text-center text-[13px] text-gray-600">{missing}</p>}
            {step === 'photos' && <Button block size="lg" disabled={!!missing || reading || (looking && !isMine(draft, 'title'))} onClick={leavePhotos}>{c('Ver cuánto vale usado', 'See what it is worth used', '看看二手值多少')}</Button>}
            {step === 'price' && <Button block size="lg" disabled={!!missing} onClick={next}>{priced ? c(`Usar ${money(price)}`, `Use ${money(price)}`, `就用 ${money(price)}`) : c('Continuar', 'Continue', '继续')}</Button>}
            {step === 'delivery' && <Button block size="lg" disabled={!!missing} onClick={next}>{c('Continuar', 'Continue', '继续')}</Button>}
            {step === 'help' && (
                <div className="flex gap-2.5">
                    <Button size="lg" variant="secondary" className="flex-1" onClick={() => delegate(false)}>{c('Contesto yo', "I'll answer", '我自己回')}</Button>
                    <Button size="lg" className="flex-[1.5]" disabled={!draft.assistant.negotiate && !draft.assistant.answer} onClick={() => delegate(true)}>{c('Sí, contesta por mí', 'Yes, answer for me', '好，帮我回')}</Button>
                </div>
            )}
            {step === 'preview' && <Button block size="lg" loading={busy} disabled={!!missing || (!user && !kept)} onClick={publish}>{user ? c('Publicar', 'Publish', '发布') : c('Entrar y publicar', 'Sign in and publish', '登录并发布')}</Button>}
        </div>
    );

    return (
        <>
            <Sheet
                open
                variant="full"
                onClose={() => { if (busy) return; if (step === 'done') steps.leave(); else back(); }}
                dismissible={!busy}
                labelledBy="sell-title"
                bodyClassName="px-5 pb-10"
                header={
                    <div className="mx-auto flex h-14 w-full max-w-xl items-center gap-1 px-2 md:mt-4 md:px-0">
                        {step === 'done' ? <IconButton onClick={() => steps.leave()} aria-label={t('modal.close')}><X size={22} /></IconButton>
                            : <IconButton disabled={busy} onClick={back} aria-label={position > 0 ? t('detail.back') : t('modal.close')}>{position > 0 ? <ArrowLeft size={22} /> : <X size={22} />}</IconButton>}
                        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-gray-600">{position > 0 && step !== 'done' ? draft.title : c('Vender', 'Sell', '发布商品')}</span>
                        {step === 'photos' && !draftIsEmpty(draft) && <IconButton onClick={() => setAsking('discard')} aria-label={c('Borrar borrador', 'Delete draft', '删除草稿')}><Trash2 size={19} /></IconButton>}
                        {step !== 'done' && draft.photos.length > 0 && <span className="pr-3 text-sm font-semibold text-gray-600">{c(`${position + 1} de ${order.length}`, `${position + 1} of ${order.length}`, `${position + 1}/${order.length}`)}</span>}
                    </div>
                }
                footer={footer}
            >
                <div
                    ref={top}
                    className="mx-auto w-full max-w-xl pt-2 md:pt-6"
                    onDragOver={step === 'photos' ? e => e.preventDefault() : undefined}
                    onDrop={step === 'photos' ? e => { e.preventDefault(); const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/')); if (files.length) void addPhotos(files); } : undefined}
                >
                    {inputs}
                    {step === 'photos' ? photosStep : step === 'price' ? priceStep : step === 'delivery' ? deliveryStep : step === 'help' ? helpStep : step === 'preview' ? previewStep : doneStep}
                </div>
            </Sheet>
            <ConfirmSheet
                open={asking === 'discard'}
                onClose={() => setAsking(null)}
                onConfirm={() => { setAsking(null); startOver(); }}
                destructive
                title={c('¿Borrar este borrador?', 'Delete this draft?', '删除这个草稿？')}
                description={c('Se pierden las fotos y el texto.', 'The photos and text are lost.', '照片和文字都会丢失。')}
                confirmLabel={c('Borrar', 'Delete', '删除')}
                cancelLabel={t('chat.cancel')}
            />
            <ConfirmSheet
                open={asking === 'other'}
                onClose={() => setAsking(null)}
                onConfirm={() => { setAsking(null); startOver(); if (seed) applySeed(seed); }}
                title={c('Tienes un anuncio a medias.', 'You have an unfinished listing.', '你有一个没发完的商品。')}
                description={draft.title ? c(`“${draft.title}”. Si empiezas otro, ese se borra.`, `“${draft.title}”. If you start another, that one is deleted.`, `"${draft.title}"。如果新建，这个会被删除。`) : c('Si empiezas otro, ese se borra.', 'If you start another, that one is deleted.', '如果新建，之前的会被删除。')}
                confirmLabel={c('Empezar otro', 'Start another', '新建')}
                cancelLabel={c('Seguir con ese', 'Keep that one', '继续之前的')}
            />
        </>
    );
};
