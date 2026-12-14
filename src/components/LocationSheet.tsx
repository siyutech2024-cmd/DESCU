import React from 'react';
import { Check, Globe } from 'lucide-react';
import { useLanguage } from '@/i18n';
import { useRegion, REGIONS } from '@/contexts/RegionContext';
import { MARKETS } from '../../api/_lib/domain/markets';
import { PlacePicker } from '@/features/location/PlacePicker';
import { hasCoords, type PlaceValue } from '@/features/location/places';
import { useCopy } from '@/i18n/useCopy';
import { Sheet } from './ui/Sheet';

export const LocationSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  place: PlaceValue | null;
  choose: (value: PlaceValue | null) => void;
}> = ({ open, onClose, place, choose }) => {
  const c = useCopy();
  const { t } = useLanguage();
  const { region, setRegion } = useRegion();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="bottom"
      size="md"
      title={
        <span className="flex items-center gap-2">
          <Globe size={20} className="text-brand-600" />
          {t('region.select')}
        </span>
      }
    >
      <div className="mb-4">
        <p className="mb-3 text-sm">
          {c('Elige una zona para ver distancias', 'Choose an area for distances', '选择区域后显示距离')}
        </p>
        <PlacePicker
          value={place}
          requirePin
          onChange={(p) => {
            choose(p);
            if (hasCoords(p)) onClose();
          }}
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-xs text-gray-500">
            {c('Esta pestaña recuerda tu zona aproximada.', 'This tab remembers your approximate area.', '此标签页会记住大致位置。')}
          </p>
          {place && <button type="button" className="text-sm font-semibold text-brand-700 py-2 shrink-0" onClick={() => { choose(null); onClose(); }}>
            {c('Borrar zona', 'Clear area', '清除区域')}
          </button>}
        </div>
      </div>

      <div className="space-y-2" role="radiogroup" aria-label={t('region.select')}>
        {REGIONS.map((r) => {
          const selected = region === r.code;
          const full = MARKETS[r.code].level === 'full';
          return (
            <button
              key={r.code}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => {
                if (region !== r.code) choose(null);
                setRegion(r.code);
                onClose();
              }}
              className={`w-full min-h-[56px] flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border text-left transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${selected ? 'bg-brand-50 border-brand-300' : 'bg-white border-gray-100 hover:border-brand-100'}`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="text-2xl leading-none">{r.flag}</span>
                <span className="min-w-0">
                  <span className="block font-bold text-gray-900">{r.name}</span>
                  <span className="block text-xs text-gray-500">
                    {r.currency} · {full ? t('market.full') : t('market.meetup')}
                  </span>
                </span>
              </span>
              {selected && (
                <span className="w-6 h-6 bg-brand-600 rounded-full flex items-center justify-center flex-shrink-0">
                  <Check size={14} className="text-white" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
};
