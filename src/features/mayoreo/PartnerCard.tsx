import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useCopy } from '@/i18n/useCopy';
import { useRegion } from '@/contexts/RegionContext';
import { api } from '@/lib/api/client';
import { notify } from '@/lib/toast';
import { Button } from '@/components/ui/primitives';
import { partnerPath } from './partner';
import { BASE_URL } from '../../../api/_lib/seo/site';

interface Known { partner: { code: string; status: 'active' | 'paused' } | null; sums?: { open: number; earned: number; paid: number } }

/** On the page of one's account: the way to a link of one's own, or the link itself, ready to copy, and what it brought. */
export const PartnerCard: React.FC<{ userId: string; className?: string }> = ({ userId, className = '' }) => {
    const c = useCopy();
    const { formatCurrency } = useRegion();
    const navigate = useNavigate();
    // The same answer as on /mayoreo/socios. Without it the card simply leads there.
    const { data, isLoading } = useQuery<Known>({ queryKey: ['mayoreo', 'partner', userId], queryFn: ({ signal }) => api.get<Known>('/api/mayoreo/partner', { auth: 'required', signal }), staleTime: 30_000 });
    const partner = data?.partner?.status === 'active' ? data.partner : null;
    const link = partner ? `${BASE_URL}${partnerPath(partner.code)}` : '';
    const open = () => navigate('/mayoreo/socios');
    const copy = async () => { try { await navigator.clipboard.writeText(link); notify.success(c('Enlace copiado', 'Link copied', '链接已复制')); } catch { open(); } };

    if (isLoading) return <div className={`h-[76px] animate-pulse rounded-3xl bg-gray-100 ${className}`} aria-hidden="true" />;
    return (
        <div className={`flex items-center gap-3 rounded-3xl bg-blush pr-4 ${className}`}>
            <button type="button" onClick={open} className="flex min-h-[76px] min-w-0 flex-1 items-center gap-3 rounded-3xl py-3.5 pl-4 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200">
                <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-gray-900">{partner ? c('Tu enlace de mayoreo', 'Your wholesale link', '你的批发分销链接') : c('Recomienda mayoreo y gana 2%', 'Recommend wholesale and earn 2%', '推荐批发，赚 2% 佣金')}</span>
                    <span className={`mt-0.5 block text-[13px] leading-[18px] text-gray-700 ${partner ? 'truncate' : ''}`}>{partner ? link.replace('https://', '') : c('Saca tu enlace y compártelo con quien tiene tienda.', 'Get your link and share it with shop owners.', '生成你的专属链接，发给开店的朋友。')}</span>
                    {partner && <span className="mt-0.5 block text-[13px] leading-[18px] text-gray-700">{c('Por pagarte', 'To be paid', '待结算')}: {formatCurrency(data?.sums?.earned ?? 0, 'MXN')}</span>}
                </span>
                {!partner && <ChevronRight size={18} className="flex-shrink-0 text-gray-500" />}
            </button>
            {partner && <Button size="sm" variant="secondary" className="flex-shrink-0" onClick={copy}>{c('Copiar', 'Copy', '复制')}</Button>}
        </div>
    );
};
