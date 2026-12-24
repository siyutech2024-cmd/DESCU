import { LINK_DAYS, PARTNER_CODE } from '../../../api/_lib/domain/wholesaleOrders';

/**
 * The distributor whose link somebody opened: descu.ai/mayoreo?socio=K7Q2M, or any other page of Mayoreo with the same
 * ending. The last link counts, for thirty days; an order carries the code, so the commission finds its owner.
 */
const KEY = 'descu.socio.v1';

/** Call once when the page opens. */
export const notePartner = (address: URL = new URL(window.location.href)): void => {
    const code = (address.searchParams.get('socio') ?? '').trim().toUpperCase();
    if (!PARTNER_CODE.test(code)) return;
    try { localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })); } catch { /* then the link brings nobody a commission */ }
};
export const broughtBy = (): string | null => {
    try {
        const { code, at } = JSON.parse(localStorage.getItem(KEY) || 'null') ?? {};
        return typeof code === 'string' && PARTNER_CODE.test(code) && Date.now() - at < LINK_DAYS * 86_400_000 ? code : null;
    } catch {
        return null;
    }
};
/** Any page of Mayoreo with the code of a distributor. */
export const partnerPath = (code: string, path = '/mayoreo'): string => `${path}${path.includes('?') ? '&' : '?'}socio=${code}`;
