import React from 'react';
import { useLanguage } from '@/i18n';
import { useRegion, REGIONS } from '@/contexts/RegionContext';
import { regionName } from '@/lib/regionName';
import { MARKETS } from '../../api/_lib/domain/markets';
import { PlacePicker } from '@/features/location/PlacePicker';
import { hasCoords, type PlaceValue } from '@/features/location/places';
import { useCopy } from '@/i18n/useCopy';
import { Sheet } from './ui/Sheet';
import { Button } from './ui/primitives';

export const LocationSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  place: PlaceValue | null;
  choose: (value: PlaceValue | null) => void;
  /** Somebody picked another country. */
  onCountry?: () => void;
}> = ({ open, onClose, place, choose, onCountry }) => {
  const c = useCopy();
  const { t, language } = useLanguage();
  const { region, setRegion } = useRegion();
  return (
    <Sheet open={open} onClose={onClose} variant="bottom" size="md" title={c('¿Desde dónde buscas?', 'Where are you looking from?', '你在哪里找？')} closeLabel={t('modal.close')}>
      <p className="mb-3 text-[15px] leading-[22px] text-gray-600">
        {c('Con tu zona te digo qué queda cerca. Solo guardo la zona aproximada, en este dispositivo.', 'With your area I can tell you what is nearby. I only keep the rough area, on this device.', '有了区域就能算距离。只在这台设备上保存大概位置。')}
      </p>
      <PlacePicker
        value={place}
        requirePin
        onChange={(p) => {
          choose(p);
          if (hasCoords(p)) onClose();
        }}
      />
      {place && (
        <Button variant="ghost" size="sm" className="mt-1.5 !px-0" onClick={() => { choose(null); onClose(); }}>
          {c('Quitar mi zona', 'Remove my area', '清除区域')}
        </Button>
      )}

      <h3 className="mb-1 mt-6 text-base font-bold">{c('País', 'Country', '国家')}</h3>
      <div role="radiogroup" aria-label={t('region.select')} className="border-b border-gray-200">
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
                if (region !== r.code) { choose(null); onCountry?.(); }
                setRegion(r.code);
                onClose();
              }}
              className="flex min-h-[56px] w-full items-center gap-3 border-t border-gray-200 py-2 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
            >
              <span aria-hidden="true" className={`h-6 w-6 flex-shrink-0 rounded-full ${selected ? 'border-[7px] border-gray-900' : 'border-2 border-gray-400'}`} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold first-letter:uppercase">{regionName(r.code, language)}</span>
                <span className="block text-[13px] text-gray-500">{r.currency} · {full ? t('market.full') : t('market.meetup')}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
};
