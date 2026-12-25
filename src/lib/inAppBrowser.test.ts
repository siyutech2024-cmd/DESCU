import { isInAppBrowser, realBrowserLink } from './inAppBrowser';

const FB_ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A155M Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0;]';
const FB_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/480.0]';
const CHROME = 'Mozilla/5.0 (Linux; Android 14; SM-A155M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

describe('browsers inside other apps', () => {
    it('knows them from the real ones', () => {
        expect([FB_ANDROID, FB_IPHONE].map(a => isInAppBrowser(a))).toEqual([true, true]);
        expect([CHROME, SAFARI].map(a => isInAppBrowser(a))).toEqual([false, false]);
    });
    it('leads to Chrome or Safari with the same page', () => {
        const page = 'https://descu.ai/busco/iphone-13-usado?max=6000#publicar';
        expect(realBrowserLink(page, FB_ANDROID)).toBe('intent://descu.ai/busco/iphone-13-usado?max=6000#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fdescu.ai%2Fbusco%2Fiphone-13-usado%3Fmax%3D6000%23publicar;end');
        expect(realBrowserLink(page, FB_IPHONE)).toBe('x-safari-https://descu.ai/busco/iphone-13-usado?max=6000');
        expect(realBrowserLink(page, 'Mozilla/5.0 (Windows NT 10.0)')).toBeNull();
    });
});
