import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/primitives';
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
    { t } = useLanguage(),
    { region, currency } = useRegion();
  const [days, setDays] = useState(7);
  const [frequency, setFrequency] = useState('daily');
  const [saving, setSaving] = useState(false);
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
      title={
        product
          ? c('Avisar si baja de precio', 'Price drop alert', '降价提醒')
          : c('Alerta de nuevos artículos', 'New listing alert', '上新提醒')
      }
      footer={
        <Button block loading={saving} disabled={!!value.radius_km && !near} onClick={save}>
          {c('Activar alerta', 'Enable alert', '确认开启')}
        </Button>
      }
    >
      <div className="space-y-4">
        <p className="font-bold break-words">
          {product
            ? product.title + ' · < ' + product.price + ' ' + product.currency
            : [
                value.q,
                t(categoryLabelKey(category)),
                region,
                value.max_price && '≤ ' + value.max_price + ' ' + currency,
                value.delivery && t('delivery.' + value.delivery),
                value.radius_km && value.radius_km + ' km',
              ]
                .filter(Boolean)
                .join(' · ')}
        </p>
        <p className="text-sm text-gray-600">
          {c(
            'Solo avisos dentro de DESCU. Puedes pausarlos o eliminarlos en Guardados.',
            'In-app alerts only. Pause or delete in Saved.',
            '仅站内通知，可在收藏中暂停或删除。',
          )}
        </p>
        {value.radius_km && (
          <p className="text-sm">
            {near
              ? c('Guardamos la zona aproximada.', 'Approximate area saved.', '仅保存大致区域。')
              : c('Elige una zona primero', 'Choose an area first', '请先选择区域')}
          </p>
        )}
        <div className="flex gap-2">
          {['daily', 'hourly'].map((f, i) => (
            <Button key={f} variant={frequency === f ? 'primary' : 'secondary'} onClick={() => setFrequency(f)}>
              {i ? c('Cada hora', 'Hourly', '每小时') : c('A diario', 'Daily', '每天')}
            </Button>
          ))}
        </div>
        <div className="flex gap-2">
          {[7, 30].map((n) => (
            <Button key={n} variant={days === n ? 'primary' : 'secondary'} onClick={() => setDays(n)}>
              {n} {c('días', 'days', '天')}
            </Button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
