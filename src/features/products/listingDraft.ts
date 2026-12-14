export const guestDraft = 'descu-listing-v2:guest';
const pending = 'descu-resume-listing';
export const ownerKey = (id: string) => 'descu-listing-v2:' + id;

export function rememberGuestListing() {
    if (sessionStorage.getItem(guestDraft)) sessionStorage.setItem(pending, String(Date.now()));
}

// OAuth can return to the root URL. Transfer only the draft for this sign-in,
// retaining a separate account draft if one already existed on this device.
export function resumeListing(id: string) {
    const time = Number(sessionStorage.getItem(pending));
    if (!time || Date.now() - time > 15 * 60 * 1000) return false;
    const draft = sessionStorage.getItem(guestDraft);
    if (!draft) return false;
    const key = ownerKey(id);
    let index = 0;
    while (localStorage.getItem(key + (index ? '.' + index : ''))) index++;
    localStorage.setItem(key + (index ? '.' + index : ''), draft);
    sessionStorage.removeItem(guestDraft);
    sessionStorage.removeItem(pending);
    return true;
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
