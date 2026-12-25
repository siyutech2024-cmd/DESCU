/**
 * Facebook, Instagram, TikTok and others open links in a small browser of their own. Google refuses to sign anybody in there
 * ("disallowed_useragent"), so people get a way into their real browser, or sign in with a code by e-mail.
 */
const APPS = /FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|BytedanceWebview|Line\/|MicroMessenger|Snapchat|Pinterest\/\S+ ?\(|Twitter for|LinkedInApp|GSA\/|; wv\)/i;
export const isInAppBrowser = (agent: string = navigator.userAgent): boolean => APPS.test(agent);
const isAndroid = (agent: string) => /Android/i.test(agent);
const isIPhone = (agent: string) => /iPhone|iPad|iPod/i.test(agent);

/** The same page in Chrome or Safari; null where there is no such door and the person copies the address. */
export const realBrowserLink = (address: string = window.location.href, agent: string = navigator.userAgent): string | null => {
    const url = new URL(address);
    if (url.protocol !== 'https:') return null;
    const rest = `${url.host}${url.pathname}${url.search}`;
    if (isAndroid(agent)) return `intent://${rest}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url.href)};end`;
    return isIPhone(agent) ? `x-safari-https://${rest}` : null;
};
