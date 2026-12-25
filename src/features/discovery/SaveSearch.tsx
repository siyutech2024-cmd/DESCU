import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Sheet } from '@/components/ui/Sheet';
import { Button, ChoiceChip, Switch } from '@/components/ui/primitives';
import { cameFrom } from '@/lib/cameFrom';
import { tell } from '@/lib/events';
import { useCopy } from '@/i18n/useCopy';
import { useLanguage } from '@/i18n';
import { useRegion } from '@/contexts/RegionContext';
import { categoryLabelKey } from '@/features/products/categories';
import { notify } from '@/lib/toast';
import { api } from '@/lib/api/client';
import type { Criteria } from './intent';
import type { Coordinates, Region, Product } from '@/types';

export interface Alert extends Criteria {
  product_id?: string;
  watch_price?: number;
  currency?: string;
  id: string;
  category: string;
  region: Region;
  frequency: 'daily' | 'hourly';
  paused: boolean;
  lat: number | null;
  lng: number | null;
  expires_at: string;
}
export function SaveSearch({
  value,
  near,
  category,
  close,
  product,
}: {
  product?: Product;
  value: Criteria;
  near: Coordinates | null;
  category: string;
  close: () => void;
}) {
  const c = useCopy(),
    { t, language } = useLanguage(),
    { region, currency, formatCurrency } = useRegion();
  const [days, setDays] = useState(7);
  const [frequency, setFrequency] = useState('daily');
  const [saving, setSaving] = useState(false);
  /** Off unless somebody says so: an alert is nobody else's business. */
  const [shown, setShown] = useState(false);
  const cache = useQueryClient();
  async function save() {
    setSaving(true);
    try {
      await api.post(
        '/api/saved-searches',
        {
          ...value,
          category,
          region,
          days,
          frequency,
          product_id: product?.id,
          ...(value.radius_km ? { lat: near?.latitude, lng: near?.longitude } : {}),
        },
        { auth: 'required' },
      );
      cache.invalidateQueries({ queryKey: ['alerts'] });
      if (shown && value.q) {
        await api.post('/api/busco', { q: value.q, max_price: value.max_price, source: cameFrom() ?? undefined, lang: language }, { auth: 'required' });
        tell('request', { side: 'usado', q: value.q.toLowerCase().slice(0, 80), value: value.max_price, extra: { member: true } });
        cache.invalidateQueries({ queryKey: ['wanted'] });
        cache.invalidateQueries({ queryKey: ['my-requests'] });
      }
      notify.success(c('Alerta guardada', 'Alert saved', '提醒已保存'));
      close();
    } catch (error) {
      notify.fromError(error, c('No se pudo guardar', 'Could not save search', '提醒保存失败'));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Sheet
      open
      onClose={close}
      variant="bottom"
      size="sm"
      title={product ? c('¿Te aviso si baja?', 'Tell you if it drops?', '降价时提醒你？') : c('¿Sigo buscando por ti?', 'Shall I keep looking for you?', '要我继续帮你找吗？')}
      closeLabel={t('modal.close')}
      footer={
        <Button block size="lg" loading={saving} disabled={!!value.radius_km && !near} onClick={save}>
          {c('Sí, avísame', 'Yes, tell me', '好，提醒我')}
        </Button>
      }
    >
      <p className="break-words text-[15px] font-semibold leading-[22px]">
        {product
          ? `${product.title}, ${c('por menos de', 'for under', '低于')} ${formatCurrency(Number(product.price), product.currency || 'MXN')}`
          : [
              value.q || t(categoryLabelKey(category)),
              value.q && category !== 'all' && t(categoryLabelKey(category)),
              value.max_price && c(`hasta ${formatCurrency(value.max_price, currency)}`, `up to ${formatCurrency(value.max_price, currency)}`, `${formatCurrency(value.max_price, currency)} 以内`),
              value.delivery && t('delivery.' + value.delivery),
              value.radius_km && c(`a menos de ${value.radius_km} km`, `within ${value.radius_km} km`, `${value.radius_km} 公里内`),
            ].filter(Boolean).join(', ')}
      </p>
      {value.radius_km && !near && <p className="mt-1.5 text-sm text-red-700">{c('Elige una zona primero', 'Choose an area first', '请先选择区域')}</p>}
      <p className="mb-2 mt-5 text-sm font-semibold">{c('Reviso', 'I check', '检查频率')}</p>
      <div className="flex flex-wrap gap-2">
        <ChoiceChip selected={frequency === 'daily'} onClick={() => setFrequency('daily')}>{c('cada día', 'every day', '每天')}</ChoiceChip>
        <ChoiceChip selected={frequency === 'hourly'} onClick={() => setFrequency('hourly')}>{c('cada hora', 'every hour', '每小时')}</ChoiceChip>
      </div>
      <p className="mb-2 mt-5 text-sm font-semibold">{c('Durante', 'For', '持续')}</p>
      <div className="flex flex-wrap gap-2">
        {[7, 30].map((n) => (
          <ChoiceChip key={n} selected={days === n} onClick={() => setDays(n)}>{n} {c('días', 'days', '天')}</ChoiceChip>
        ))}
      </div>
      {!product && value.q && (
        <div className="mt-5 flex items-start justify-between gap-4 rounded-2xl bg-blush p-4">
          <div className="min-w-0">
            <p id="show-request" className="text-[15px] font-semibold leading-[21px]">{c('Que lo vean los vendedores', 'Let sellers see it', '让卖家也看到')}</p>
            <p className="mt-0.5 text-[13px] leading-[19px] text-gray-600">{c('Sale en “Se busca” con tu presupuesto, sin tu nombre.', 'It appears under “Wanted” with your budget, without your name.', '显示在"求购"里，有预算，没有你的名字。')}</p>
          </div>
          <Switch on={shown} onChange={setShown} labelledBy="show-request" />
        </div>
      )}
      <p className="mt-5 text-[13px] leading-[19px] text-gray-500">
        {c('Te aviso cuando haya algo nuevo. Puedes pararlo cuando quieras en Guardados.', 'I tell you when there is something new. Stop it any time in Saved.', '有新的就通知你，随时可以在“收藏”里停止。')}
      </p>
    </Sheet>
  );
}
