import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Download } from 'lucide-react';
import { api } from '@/lib/api/client';
import { copyText } from '@/lib/clipboard';
import { SmallPicture } from '@/features/mayoreo/ProductPicture';
import { Button, ChoiceChip, Field, inputClass } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import type { Proposal, Shelf } from '../../../api/_lib/domain/wholesaleShelf';
import { linesOf, orderFromList, readList, type WholesaleProduct } from '../../../api/_lib/domain/wholesaleOrder';
import { BUDGETS } from '@/features/mayoreo/listStore';
import { SHOPS, shopName, type ShopType } from '@/features/mayoreo/shops';
import { CHANNELS, productPath, productPosts, promoLink, shopPath, shopPosts, slugPath, slugPosts, type ChannelId } from '../utils/promo';
import { groupName } from './GroupPicker';
import { categoryById } from '../../../api/_lib/domain/wholesaleGroups';
import { getAdminLang } from '../i18n';

export type Promoted = { product: WholesaleProduct } | { slug: string } | { shops: true };

const save = async (src: string, name: string) => {
    try {
        const blob = await (await fetch(src)).blob(), url = URL.createObjectURL(blob), a = document.createElement('a');
        Object.assign(a, { href: url, download: name });
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
        window.open(src, '_blank', 'noopener');
    }
};

/** 推广: a ready post for one product, a whole category or a kind of shop, with pictures and a link that says where it was put. */
export const PromoSheet: React.FC<{ of: Promoted | null; onClose: () => void }> = ({ of, onClose }) => {
    const [channel, setChannel] = useState<ChannelId>('grupo');
    const [label, setLabel] = useState('');
    const [variant, setVariant] = useState(0);
    const [shelf, setShelf] = useState<Shelf | null>(null);
    const [shop, setShop] = useState<ShopType>('papeleria');
    const [budget, setBudget] = useState(BUDGETS[1]);
    const [proposal, setProposal] = useState<Proposal | null>(null);
    const slug = of && 'slug' in of ? of.slug : null;
    useEffect(() => {
        setShelf(null);
        setVariant(0);
        if (!slug) return;
        let here = true;
        api.get<Shelf>('/api/mayoreo/shelf', { params: { slug } }).then(s => { if (here) setShelf(s); }, () => toast.error('加载失败'));
        return () => { here = false; };
    }, [slug]);
    const forShops = !!of && 'shops' in of;
    useEffect(() => {
        setProposal(null);
        if (!forShops) return;
        let here = true;
        api.get<Proposal>('/api/mayoreo/proposal', { params: { shop, budget } }).then(p => { if (here) setProposal(p); }, () => toast.error('加载失败'));
        return () => { here = false; };
    }, [forShops, shop, budget]);

    const { posts, link, pictures } = useMemo(() => {
        if (!of) return { posts: [], link: '', pictures: [] };
        if ('product' in of) {
            const to = promoLink(productPath(of.product), channel, label);
            return { posts: productPosts(of.product, to), link: to, pictures: of.product.images };
        }
        if ('shops' in of) {
            const to = promoLink(shopPath(shop, budget), channel, label), chosen = proposal ? linesOf(proposal.products, orderFromList(proposal.products, readList(proposal.list)).order) : [];
            return { posts: proposal ? shopPosts(shop, budget, proposal.products, proposal.list, to) : [], link: to, pictures: chosen.slice(0, 6).map(p => p.images[0]).filter(Boolean) };
        }
        const to = promoLink(slugPath(of.slug), channel, label);
        return { posts: shelf ? slugPosts(of.slug, { designs: shelf.designs, from: shelf.from ?? null, to: shelf.to ?? null, least: shelf.least ?? null }, to) : [], link: to, pictures: shelf?.cards.slice(0, 6).map(c => c[0].images[0]).filter(Boolean) ?? [] };
    }, [of, channel, label, shelf, shop, budget, proposal]);
    const post = posts[variant % Math.max(1, posts.length)] ?? '';
    const copy = async (text: string, done: string) => { if (await copyText(text)) toast.success(done); else toast.error('没有复制成功'); };
    const lang = getAdminLang();
    const name = !of || 'shops' in of ? '' : 'product' in of ? of.product.title_zh || of.product.title_es : groupName(of.slug) || categoryById(of.slug)?.name[lang] || '';

    return (
        <Sheet open={!!of} onClose={onClose} variant="bottom" size="lg" layer="modal-top" title="推广" closeLabel="关闭"
            footer={<div className="flex gap-2.5"><Button size="lg" variant="secondary" className="flex-1" onClick={() => copy(link, '链接已复制')}>只要链接</Button><Button size="lg" className="flex-1" disabled={!post} onClick={() => copy(post, '文案已复制')}>复制文案</Button></div>}>
            <div className="space-y-6 pb-5">
                {forShops ? (
                    <section>
                        <h3 className="mb-2.5 text-[15px] font-bold">给哪类店</h3>
                        <div data-no-translate className="flex flex-wrap gap-2">{SHOPS.map(s => <ChoiceChip key={s} selected={shop === s} onClick={() => setShop(s)}>{shopName(s, lang)}</ChoiceChip>)}</div>
                        <h3 className="mb-2.5 mt-5 text-[15px] font-bold">预算</h3>
                        <div data-no-translate className="flex flex-wrap gap-2">{BUDGETS.map(b => <ChoiceChip key={b} selected={budget === b} onClick={() => setBudget(b)}>MX${b.toLocaleString('en-US')}</ChoiceChip>)}</div>
                        {proposal && !proposal.suited && <p className="mt-3 text-[15px] leading-[22px] text-gray-600">现在还没有专门适合这类店的商品，清单是从全部商品里配的。</p>}
                    </section>
                ) : <p data-no-translate className="text-[15px] font-semibold">{name}</p>}
                <section>
                    <h3 className="mb-2.5 text-[15px] font-bold">发到哪里</h3>
                    <div className="flex flex-wrap gap-2">{CHANNELS.map(x => <ChoiceChip key={x.id} selected={channel === x.id} onClick={() => setChannel(x.id)}>{x.name}</ChoiceChip>)}</div>
                    <Field className="mt-4" label="给这次推广起个名字" htmlFor="promo-label" hint="比如小组名。客户从这个链接下单，订单里会写上它。"><input id="promo-label" value={label} maxLength={40} onChange={e => setLabel(e.target.value)} placeholder="papelerias-cdmx" className={inputClass} /></Field>
                </section>
                <section>
                    <div className="flex items-center justify-between gap-3"><h3 className="text-[15px] font-bold">文案</h3><button type="button" className="min-h-11 text-sm font-bold text-brand-700" onClick={() => setVariant(v => v + 1)}>换一种写法</button></div>
                    {post || (forShops && proposal) ? <p data-no-translate className="whitespace-pre-wrap break-words rounded-2xl bg-gray-100 p-4 text-[15px] leading-[23px]">{post}</p> : <div className="h-40 animate-pulse rounded-2xl bg-gray-100" role="status" aria-label="加载中" />}
                </section>
                {pictures.length > 0 && (
                    <section>
                        <h3 className="mb-2.5 text-[15px] font-bold">图片</h3>
                        <ul className="grid grid-cols-3 gap-2.5">
                            {pictures.map((src, i) => (
                                <li key={src} className="relative">
                                    <span className="block aspect-square overflow-hidden rounded-2xl bg-gray-100"><SmallPicture src={src} className="h-full w-full object-cover" /></span>
                                    <button type="button" aria-label={`下载第 ${i + 1} 张图`} onClick={() => save(src, `descu-${i + 1}.jpg`)} className="absolute bottom-1.5 right-1.5 grid h-11 w-11 place-items-center rounded-full bg-white/95 text-gray-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"><Download size={18} /></button>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
            </div>
        </Sheet>
    );
};
