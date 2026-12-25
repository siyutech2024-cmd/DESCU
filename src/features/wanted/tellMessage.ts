import { amount } from '../../../api/_lib/domain/wholesaleOrder';
import { BASE_URL } from '../../../api/_lib/seo/site';

/** What is sent to somebody who left a number or an address, in the language they used. */
export const tellMessage = (r: { q: string; max_price: number | null; lang: string | null }, found: { id: string; title: string; price: number; currency: string }[]): string => {
    const links = found.slice(0, 5).map(f => `• ${f.title}, $${amount(f.price)} ${f.currency}: ${BASE_URL}/product/${f.id}`).join('\n'), max = r.max_price ? `$${amount(Number(r.max_price))}` : '';
    if (r.lang === 'zh') return `你好，这里是 DESCU。你在找${r.q}${max && `（${max} 以内）`}，刚有人发布：\n${links}\n想看哪一个，点开就能联系卖家。`;
    if (r.lang === 'en') return `Hi, this is DESCU. You were looking for ${r.q}${max && ` up to ${max}`}. Somebody just listed:\n${links}\nOpen the one you like and write to the seller.`;
    return `Hola, somos DESCU. Buscabas ${r.q}${max && ` hasta ${max}`}. Acaban de publicar:\n${links}\nAbre el que te guste y escríbele al vendedor.`;
};
