/**
 * Codes by which Pinterest, Meta, Bing and others see that descu.ai is ours. They are pasted in the back office
 * (批发推广) the way each platform gives them, a <meta> tag, and stand in the head of the front page. They are public.
 */
export const VERIFICATION_KEY = 'site_verification';

/** Only tags of this kind: nothing pasted here can change how the page is indexed or shown. */
const NAME = /^(?=.*(verif|validat))[a-z0-9.:_-]{3,60}$/i, CODE = /^[A-Za-z0-9_=.-]{6,120}$/;
const attribute = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)?.[1].trim() ?? '';

export const readVerification = (pasted: string): { name: string; content: string }[] => {
    const codes = new Map<string, string>();
    for (const tag of pasted.slice(0, 5000).match(/<meta\s[^>]*>/gi) ?? []) {
        const name = attribute(tag, 'name'), content = attribute(tag, 'content');
        if (NAME.test(name) && CODE.test(content)) codes.set(name, content);
    }
    return [...codes].map(([name, content]) => ({ name, content }));
};
export const verificationTags = (pasted: string): string => readVerification(pasted).map(c => `<meta name="${c.name}" content="${c.content}" />`).join('\n');
