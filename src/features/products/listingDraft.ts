export const guestDraft = 'descu-listing-v2:guest';
const pending = 'descu-resume-listing';
export const ownerKey = (id: string) => 'descu-listing-v2:' + id;

/** `step`: where the guest was when asked to sign in; that is where they continue. */
export function rememberGuestListing(step = 'photos') {
    if (sessionStorage.getItem(guestDraft)) sessionStorage.setItem(pending, `${Date.now()}:${step}`);
}

// OAuth can return to the root URL. Transfer only the draft for this sign-in,
// retaining a separate account draft if one already existed on this device.
// Returns the step to continue at, or null when nothing was pending.
export function resumeListing(id: string): string | null {
    const [at, step] = (sessionStorage.getItem(pending) ?? '').split(':');
    const time = Number(at);
    if (!time || Date.now() - time > 15 * 60 * 1000) return null;
    const draft = sessionStorage.getItem(guestDraft);
    if (!draft) return null;
    const key = ownerKey(id);
    let index = 0;
    while (localStorage.getItem(key + (index ? '.' + index : ''))) index++;
    localStorage.setItem(key + (index ? '.' + index : ''), draft);
    sessionStorage.removeItem(guestDraft);
    sessionStorage.removeItem(pending);
    return step || 'photos';
}

export function draftKey(id?: string) {
    if (!id) return guestDraft;
    const key = ownerKey(id);
    try {
        let index = 0;
        while (localStorage.getItem(key + '.' + (index + 1))) index++;
        return index ? key + '.' + index : key;
    } catch {
        return key;
    }
}
