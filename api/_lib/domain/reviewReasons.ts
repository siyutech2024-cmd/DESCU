/**
 * Why a listing was sent back or taken down, in words its seller can act on. The key stands at the start of
 * `products.review_note` ("[原因:photos] …"); whatever support wrote after it stays between them.
 */
export const REVIEW_REASONS = {
    photos: ['Las fotos no muestran bien el artículo. Sube otras más claras.', 'The photos do not show the item well. Upload clearer ones.', '照片没有把东西拍清楚，请换几张。'],
    text: ['El título o la descripción no corresponden al artículo.', 'The title or the description does not match the item.', '标题或介绍和东西不符。'],
    contact: ['Quita teléfonos, enlaces y redes sociales: los compradores te escriben por DESCU.', 'Remove phone numbers, links and social media: buyers write to you on DESCU.', '请删掉电话、链接和社交账号，买家会在 DESCU 里联系你。'],
    price: ['El precio no parece real. Pon lo que de verdad pides.', 'The price does not look real. Put what you really ask for.', '价格看起来不真实，请填实际售价。'],
    twice: ['Ya tienes publicado el mismo artículo.', 'You already have the same item listed.', '同一件东西重复发布了。'],
    banned: ['Este artículo no se puede vender en DESCU.', 'This item cannot be sold on DESCU.', '这类东西不能在 DESCU 上卖。'],
} as const satisfies Record<string, readonly [string, string, string]>;

export type ReviewReason = keyof typeof REVIEW_REASONS;
/** What each one is called in the admin panel. */
export const REASON_NAMES: Record<ReviewReason, string> = { photos: '照片不清楚', text: '文字不符', contact: '留了联系方式', price: '价格不真实', twice: '重复发布', banned: '禁止出售' };

export const isReviewReason = (v: unknown): v is ReviewReason => typeof v === 'string' && Object.prototype.hasOwnProperty.call(REVIEW_REASONS, v);
export const withReason = (reason: ReviewReason, note = ''): string => `[原因:${reason}] ${note}`.trim();
export const reasonOf = (note: string | null | undefined): ReviewReason | null => {
    const key = /^\[原因:([a-z]+)\]/.exec(note ?? '')?.[1];
    return isReviewReason(key) ? key : null;
};
