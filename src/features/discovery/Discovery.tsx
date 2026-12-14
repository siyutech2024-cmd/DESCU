import { useEffect, useRef, useState } from 'react';
import { Camera, Search, BellPlus, SlidersHorizontal, X, ChevronDown, MapPin, Loader2 } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { api, ApiError } from '@/lib/api/client';
import { useAuth } from '@/features/auth';
import { notify } from '@/lib/toast';
import { Button, inputClass } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { Dictate } from '@/components/Dictate';
import { compressImage, fileToBase64 } from '@/services/utils';
import { CATEGORIES, categoryLabelKey } from '@/features/products/categories';
import { parseIntent, type Criteria } from './intent';
import { SaveSearch } from './SaveSearch';
import type { Coordinates } from '@/types';

export interface DiscoveryProps {
  value: Criteria;
  apply: (v: Criteria) => void;
  category: string;
  choose: (s: string) => void;
  near: Coordinates | null;
  locate: () => void;
}
const tab = 'relative min-h-11 shrink-0 inline-flex items-center gap-1 px-1 text-sm font-semibold text-gray-500 ';
const selected = 'text-gray-950 after:absolute after:bottom-0.5 after:h-[3px] after:w-6 after:left-1/2 after:-translate-x-1/2 after:rounded-full after:bg-brand-600';
const pill =
  'inline-flex items-center justify-center gap-1 rounded-full px-2.5 sm:px-3.5 py-2.5 text-[13px] sm:text-sm font-semibold whitespace-nowrap min-h-11 ';
export function Discovery({ value, apply, near, locate, category, choose }: DiscoveryProps) {
  const c = useCopy();
  const { language, t } = useLanguage();
  const { currency } = useRegion();
  const { user, requireUser } = useAuth();
  const [draft, setDraft] = useState(value.q);
  const [filters, setFilters] = useState(false);
  const [save, setSave] = useState(false);
  const [photoStatus, setPhotoStatus] = useState<'reading' | 'unclear' | 'failed' | null>(null);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(value);
  const [newCat, setNewCat] = useState(category);
  const file = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const sort = value.sort ?? (value.q ? 'relevance' : near ? 'nearest' : 'newest');
  const active = !!(value.q || value.delivery || value.max_price || value.radius_km || category !== 'all');
  const open = () => {
    setNewCat(category);
    setEdit(value);
    setFilters(true);
  };
  useEffect(() => {
    setDraft(value.q);
  }, [value.q]);
  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );
  const commit = (v: Criteria) => {
    request.current++;
    setBusy(false);
    setPhotoStatus(null);
    setDraft(v.q);
    apply(v);
    if (!near && (v.radius_km || v.sort === 'nearest')) locate();
  };
  async function search(photo?: File) {
    const id = ++request.current;
    setPhotoStatus(photo ? 'reading' : null);
    const parsed = parseIntent(draft);
    let result = parsed;
    if (user && (photo || draft.trim().split(/\s+/).length >= 4 || draft.length > 12)) {
      setBusy(true);
      try {
        const image = photo ? await fileToBase64(await compressImage(photo, 800, 0.74, 150)) : undefined;
        const ai = await api.post<Criteria>(
          '/api/search-intent',
          { text: draft, image, language },
          { auth: 'required' },
        );
        result = {
          ...ai,
          max_price: parsed.max_price ?? ai.max_price,
          radius_km: parsed.radius_km ?? ai.radius_km,
          delivery: parsed.delivery ?? ai.delivery,
        };
      } catch (error) {
        if (id !== request.current) return;
        if (photo) {
          setPhotoStatus(error instanceof ApiError && error.status === 422 ? 'unclear' : 'failed');
          return;
        }
        notify.info(
            c(
              'Sin IA. Prueba con palabras clave.',
              'AI unavailable. Try keywords.',
              'AI 暂不可用，可用关键词搜索',
            ),
          );
      } finally {
        if (request.current === id) setBusy(false);
      }
    }
    if (id !== request.current) return;
    if (!photo && !result.q && draft.trim() && value.q) result.q = value.q;
    commit({ ...value, ...Object.fromEntries(Object.entries(result).filter(([, v]) => v !== undefined)) });
  }
  const chip = (text: string, key: keyof Criteria) => (
    <button className={pill + 'bg-brand-50 text-brand-800'} onClick={() => commit({ ...value, [key]: undefined })}>
      {text}
      <X size={14} />
    </button>
  );
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
        className="flex items-center pl-1 pr-1 gap-0.5 bg-gray-100 rounded-full text-gray-600 focus-within:ring-2 focus-within:ring-brand-300 md:border md:border-gray-200 md:bg-white md:shadow-sm"
      >
        <button aria-label={t('nav.search')} disabled={busy} className="w-11 h-11 md:h-12 grid place-items-center">
          {busy ? <Loader2 size={20} className="animate-spin" /> : <Search size={20} />}
        </button>
        <input
          type="search"
          enterKeyHint="search"
          maxLength={120}
          value={draft}
          onChange={(e) => {
            request.current++;
            setBusy(false);
            setPhotoStatus(null);
            setDraft(e.target.value);
          }}
          className="flex-1 h-11 md:h-12 min-w-0 outline-none text-base bg-transparent text-gray-950 placeholder:text-gray-500 [&::-webkit-search-cancel-button]:hidden"
          aria-label={t('nav.search')}
          placeholder={c('Buscar con IA', 'Search with AI', 'AI 帮你找')}
        />
        {draft && (
          <button
            type="button"
            className="grid place-items-center w-11 h-11"
            aria-label={t('modal.close')}
            onClick={() => {
              request.current++;
              setBusy(false);
              commit({ q: '' });
              choose('all');
            }}
          >
            <X size={18} />
          </button>
        )}
        <button
          className="inline-flex items-center justify-center shrink-0 h-11 min-w-11 gap-1 text-brand-700 text-xs font-bold"
          type="button"
          disabled={busy}
          aria-label={c('Buscar por foto', 'Search by photo', '拍照找货')}
          onClick={() => requireUser(() => file.current?.click())}
        >
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-2 shadow-sm">
            <Camera size={17} />
            {!draft && <span>{c('Foto IA', 'AI photo', '拍照找货')}</span>}
          </span>
        </button>
        <input
          ref={file}
          hidden
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void search(f);
            e.target.value = '';
          }}
        />
        <Dictate
          onText={(text) => {
            request.current++;
            setBusy(false);
            setPhotoStatus(null);
            setDraft(text);
          }}
        />
      </form>
      {photoStatus && <div role="status" className="flex items-center gap-2 justify-between rounded-xl bg-brand-50 text-brand-800 text-sm mt-2 px-3 min-h-11">
        <span>{photoStatus === 'reading' ? c('Identificando el producto…', 'Identifying your item…', 'AI 正在识别图片中的商品…')
          : photoStatus === 'unclear' ? c('Prueba una foto más clara', 'Try a clearer photo', '没看清商品，请换张清晰照片')
          : c('No se pudo leer la foto', 'Could not read the photo', '图片识别失败，请重试')}</span>
        <button type="button" className="font-bold py-2 shrink-0" onClick={() => {
          request.current++;
          setBusy(false);
          setPhotoStatus(null);
          if (photoStatus !== 'reading') file.current?.click();
        }}>{photoStatus === 'reading' ? c('Cancelar', 'Cancel', '取消') : c('Otra foto', 'New photo', '重新选图')}</button>
      </div>}
      <div className="flex gap-1.5 md:gap-3 items-center mb-2 mt-1 md:mt-3">
        <div className="flex flex-1 items-center min-w-0 gap-3 md:gap-5 overflow-x-auto no-scrollbar">
          <button
            aria-pressed={sort === 'newest' && !active}
            className={tab + (sort === 'newest' && !active ? selected : '')}
            onClick={() => { choose('all'); commit({ q: '', sort: 'newest' }); }}
          >
            {c('Novedades', 'Newest', '最新')}
          </button>
          <button
            aria-pressed={near != null && sort === 'nearest'}
            className={tab + (near && sort === 'nearest' ? selected : '')}
            onClick={() => commit({ ...value, sort: 'nearest' })}
          >
            <MapPin size={15} />
            {c('Cerca', 'Nearby', '附近')}
          </button>
          <button className={tab + (category !== 'all' ? selected : '')} onClick={open}>
            {category === 'all' ? c('Categorías', 'Categories', '分类') : t(categoryLabelKey(category))}
            <ChevronDown size={14} />
          </button>
        </div>
        <button onClick={open} aria-label={c('Filtros', 'Filters', '筛选')} className={`flex items-center justify-center min-h-11 min-w-11 gap-1.5 text-sm font-bold ${active ? 'text-brand-700' : 'text-gray-700'}`}>
          <SlidersHorizontal size={18} />
          <span className="hidden min-[390px]:inline">{c('Filtros', 'Filters', '筛选')}</span>
        </button>
      </div>
      {active && (
        <div className="flex flex-wrap gap-1 mb-2">
          {value.max_price && chip('≤ ' + value.max_price + ' ' + currency, 'max_price')}
          {value.radius_km && chip(value.radius_km + ' km', 'radius_km')}
          {value.delivery && chip(t('delivery.' + value.delivery), 'delivery')}
          {category !== 'all' && (
            <button className={pill + 'bg-brand-50 text-brand-800'} onClick={() => choose('all')}>
              {t(categoryLabelKey(category))}
              <X size={14} />
            </button>
          )}
          <button className={pill + 'text-brand-700 ml-auto'} onClick={() => requireUser(() => setSave(true))}>
            <BellPlus size={17} />
            {c('Crear alerta', 'Save alert', '保存提醒')}
          </button>
        </div>
      )}
      <h1 className="sr-only">
        {active ? c('Resultados', 'Results', '搜索结果') : near && sort === 'nearest'
          ? c('Cerca de ti', 'Nearby', '附近好物') : c('Recién publicados', 'Just listed', '刚刚上架')}
      </h1>
      {!near && (
        <button type="button" onClick={locate} className="mb-3 hidden md:inline-flex min-h-10 items-center gap-2 rounded-xl bg-brand-50 px-3 text-sm font-semibold text-brand-700 hover:bg-brand-100">
          <MapPin size={16} />
          {c('Elige tu zona para ver distancias', 'Choose your area to see distances', '选择区域，查看商品距离')}
        </button>
      )}
      <Sheet
        variant="bottom"
        open={filters}
        onClose={() => setFilters(false)}
        title={c('Filtros', 'Filters', '筛选')}
        footer={
          <Button
            block
            onClick={() => {
              setFilters(false);
              choose(newCat);
              commit(edit);
            }}
          >
            {c('Ver resultados', 'Show results', '查看结果')}
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {['all', ...CATEGORIES].map((k) => (
              <button
                key={k}
                onClick={() => setNewCat(k)}
                className={pill + (newCat === k ? 'bg-gray-900 text-white' : 'bg-gray-100')}
              >
                {t(categoryLabelKey(k))}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {(['max_price', 'radius_km'] as const).map((key) => (
              <label key={key}>
                {key === 'max_price'
                  ? c('Precio máx.', 'Max price', '最高价') + ' · ' + currency
                  : c('Distancia', 'Distance', '距离') + ' · km'}
                <input
                  type="number"
                  min="0"
                  className={inputClass}
                  value={edit[key] ?? ''}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      [key]:
                        Math.min(key === 'max_price' ? 1e8 : 20000, Math.max(0, Number(e.target.value))) ||
                        undefined,
                    })
                  }
                />
              </label>
            ))}
          </div>
          <label className="block">
            {t('modal.label.delivery')}
            <select
              className={inputClass}
              value={edit.delivery || ''}
              onChange={(e) =>
                setEdit({ ...edit, delivery: (e.target.value as Criteria['delivery']) || undefined })
              }
            >
              <option value="">{t('cat.all')}</option>
              <option value="meetup">{t('delivery.meetup')}</option>
              <option value="shipping">{t('delivery.shipping')}</option>
            </select>
          </label>
          <label className="block">
            {c('Ordenar', 'Sort', '排序')}
            <select
              className={inputClass}
              value={edit.sort || ''}
              onChange={(e) => setEdit({ ...edit, sort: (e.target.value as Criteria['sort']) || undefined })}
            >
              <option value="">{c('Relevancia', 'Relevance', '相关度')}</option>
              <option value="nearest">{c('Más cercanos', 'Nearest first', '距离最近')}</option>
              <option value="newest">{c('Recientes', 'Latest', '最新')}</option>
              <option value="price_asc">{c('Precio menor', 'Lowest price', '价格升序')}</option>
              <option value="price_desc">{c('Precio mayor', 'Highest price', '价格降序')}</option>
            </select>
          </label>
          <Button
            variant="ghost"
            onClick={() => {
              setEdit({ q: '' });
              setNewCat('all');
            }}
          >
            {c('Borrar filtros', 'Reset', '重置')}
          </Button>
        </div>
      </Sheet>
      {save && <SaveSearch value={value} category={category} near={near} close={() => setSave(false)} />}
    </>
  );
}
