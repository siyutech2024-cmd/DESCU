import { draftKey, guestDraft, rememberGuestListing, resumeListing } from '../listingDraft';
function storage() {
    const data = new Map<string, string>();
    return {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => data.set(k, v),
        removeItem: (k: string) => data.delete(k),
    };
}
beforeEach(() => {
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage() });
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage() });
});

test('only an explicit guest sign-in resumes a listing, without overwriting existing work', () => {
    sessionStorage.setItem(guestDraft, 'guest');
    const account = draftKey('seller');
    localStorage.setItem(account, 'original');
    expect(resumeListing('seller')).toBe(false);
    rememberGuestListing();
    expect(resumeListing('seller')).toBe(true);
    expect(localStorage.getItem(draftKey('seller'))).toBe('guest');
    expect(sessionStorage.getItem(guestDraft)).toBeNull();
    expect(resumeListing('other')).toBe(false);
    localStorage.removeItem(draftKey('seller'));
    expect(localStorage.getItem(draftKey('seller'))).toBe('original');
});
