import React, { useState } from 'react';
import { Check, Globe, LocateFixed, MapPin } from 'lucide-react';
import { useLanguage } from '@/i18n';
import { useRegion, REGIONS } from '@/contexts/RegionContext';
import { MARKETS } from '../../api/_lib/domain/markets';
import { supabase } from '@/services/supabase';
import { api, ApiError } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import type { DetailedLocationInfo } from '@/services/locationService';
import { Sheet } from './ui/Sheet';
import { Button } from './ui/primitives';

/**
 * The single place to change "where": refresh the device location, or pick a market.
 * Markets without online payment are labelled so nobody is surprised at checkout.
 */
export const LocationSheet: React.FC<{ open: boolean; onClose: () => void; locationInfo?: DetailedLocationInfo | null }> = ({ open, onClose, locationInfo }) => {
  const { t } = useLanguage();
  const { region, setRegion } = useRegion();
  const [locating, setLocating] = useState(false);

  const relocate = async () => {
    setLocating(true);
    try {
      const res = await fetch('https://ipapi.co/json/');
      const data = await res.json();
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        try {
          await api.post('/api/users/update-location', { country: data.country_code, city: data.city, lat: data.latitude, lng: data.longitude }, { auth: 'required' });
        } catch (err) {
          if (!(err instanceof ApiError)) throw err;
        }
      }
      window.location.reload();
    } catch {
      notify.error(t('location.update_failed'));
      setLocating(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} variant="bottom" size="md" title={<span className="flex items-center gap-2"><Globe size={20} className="text-brand-600" />{t('region.select')}</span>}>
      <div className="mb-4 rounded-2xl bg-gray-50 border border-gray-100 p-3.5 flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-white text-brand-600 flex items-center justify-center flex-shrink-0 border border-gray-100"><MapPin size={18} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">{t('region.current_location')}</p>
          <p className="text-sm font-bold text-gray-900 truncate">{locationInfo?.displayName || t('location.unknown')}</p>
        </div>
        <Button size="sm" variant="secondary" loading={locating} icon={<LocateFixed size={15} />} onClick={relocate}>{t('location.update')}</Button>
      </div>

      <div className="space-y-2" role="radiogroup" aria-label={t('region.select')}>
        {REGIONS.map(r => {
          const selected = region === r.code;
          const full = MARKETS[r.code].level === 'full';
          return (
            <button
              key={r.code}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => { setRegion(r.code); onClose(); }}
              className={`w-full min-h-[56px] flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border text-left transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200 ${selected ? 'bg-brand-50 border-brand-300' : 'bg-white border-gray-100 hover:border-brand-100'}`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="text-2xl leading-none">{r.flag}</span>
                <span className="min-w-0">
                  <span className="block font-bold text-gray-900">{r.name}</span>
                  <span className="block text-xs text-gray-500">{r.currency} · {full ? t('market.full') : t('market.meetup')}</span>
                </span>
              </span>
              {selected && <span className="w-6 h-6 bg-brand-600 rounded-full flex items-center justify-center flex-shrink-0"><Check size={14} className="text-white" /></span>}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
};
