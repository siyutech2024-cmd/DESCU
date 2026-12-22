import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/i18n';
import { useCopy } from '@/i18n/useCopy';
import { notify } from '@/lib/toast';
import { submitReport, type ReportReason, type ReportTargetType } from '@/services/moderationService';
import { Sheet } from '@/components/ui/Sheet';
import { Button, Field, inputClass } from '@/components/ui/primitives';

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** What is being reported. Defaults to `'user'`. */
  targetType?: ReportTargetType;
  /** Id of the reported user / product / message / conversation. */
  targetId: string;
}

const REASONS: { id: ReportReason; label: string }[] = [
  { id: 'scam', label: 'report.reason.scam' },
  { id: 'prohibited', label: 'report.reason.prohibited' },
  { id: 'harassment', label: 'report.reason.harassment' },
  { id: 'hate', label: 'report.reason.hate' },
  { id: 'misinfo', label: 'report.reason.misinfo' },
  { id: 'other', label: 'report.reason.other' },
];

export const ReportModal: React.FC<ReportModalProps> = ({ isOpen, onClose, targetType = 'user', targetId }) => {
  const { t } = useLanguage();
  const c = useCopy();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (isOpen) { setReason(null); setDetails(''); }
  }, [isOpen, targetId]);

  const send = async () => {
    if (!reason || sending) return;
    setSending(true);
    try {
      const result = await submitReport({ target_type: targetType, target_id: targetId, reason, description: details.trim() || undefined });
      if (result?.duplicate) notify.info(t('chat.report_duplicate'));
      else notify.success(t('report.success'));
      onClose();
    } catch (error) {
      notify.fromError(error, t('chat.report_failed'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet
      open={isOpen}
      onClose={() => { if (!sending) onClose(); }}
      variant="bottom"
      size="sm"
      title={t('report.title')}
      closeLabel={t('modal.close')}
      footer={<Button block size="lg" onClick={send} disabled={!reason || (reason === 'other' && !details.trim())} loading={sending}>{t('report.submit')}</Button>}
    >
      <div role="radiogroup" aria-label={t('report.reason')} className="border-b border-gray-200">
        {REASONS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={reason === id}
            disabled={sending}
            onClick={() => setReason(id)}
            className="flex min-h-[54px] w-full items-center gap-3 border-t border-gray-200 py-2 text-left text-[15px] font-medium focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
          >
            <span aria-hidden="true" className={`h-6 w-6 flex-shrink-0 rounded-full ${reason === id ? 'border-[7px] border-gray-900' : 'border-2 border-gray-400'}`} />
            {t(label)}
          </button>
        ))}
      </div>
      {reason && (
        <Field className="mt-4" htmlFor="report-details" label={reason === 'other' ? c('Cuéntanos qué pasó', 'Tell us what happened', '请说明情况') : c('Cuéntanos más (opcional)', 'Tell us more (optional)', '补充说明（选填）')}>
          <textarea id="report-details" rows={3} maxLength={2000} value={details} onChange={e => setDetails(e.target.value)} className={inputClass} />
        </Field>
      )}
    </Sheet>
  );
};
