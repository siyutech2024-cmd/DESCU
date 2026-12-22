/** Copy text; false when neither the clipboard nor the old selection trick is allowed. */
export const copyText = async (text: string): Promise<boolean> => {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(area);
        area.select();
        try { return document.execCommand('copy'); } catch { return false; } finally { area.remove(); }
    }
};
