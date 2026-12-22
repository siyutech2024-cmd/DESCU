interface OpenSheet {
    close: () => void;
    dismissible: () => boolean;
}

// Open sheets, bottom → top. Escape on the document closes only the topmost one — even when
// focus never made it into the panel (e.g. the user clicked the page or the tab was inactive).
const openSheets: OpenSheet[] = [];
let listening = false;
const listenForEscape = () => {
    if (listening || typeof document === 'undefined') return;
    listening = true;
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        const top = openSheets[openSheets.length - 1];
        if (!top || !top.dismissible()) return;
        e.preventDefault();
        top.close();
    });
};

/** Put a sheet on top of the others. Returns the function that takes it off again. */
export const sheetOpened = (sheet: OpenSheet): (() => void) => {
    listenForEscape();
    openSheets.push(sheet);
    return () => {
        const i = openSheets.indexOf(sheet);
        if (i >= 0) openSheets.splice(i, 1);
    };
};

export const anySheetOpen = (): boolean => openSheets.length > 0;
