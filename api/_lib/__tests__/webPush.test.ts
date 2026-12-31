process.env.SUPABASE_SERVICE_ROLE_KEY = 'a secret that only the server has';
import { execFileSync } from 'node:child_process';
import { createECDH, randomBytes } from 'node:crypto';
import { pushKeys } from '../lib/noticeKeys';

/** Everywhere else the library is a stand-in. Here it is the real one, loaded the way the server loads it. */
const inNode = (code: string): string => execFileSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });

describe('the library that takes notices to browsers', () => {
    it('has the function the server calls', () => {
        expect(inNode(`const lib = await import('web-push'); console.log(typeof (typeof lib.sendNotification === 'function' ? lib : lib.default).sendNotification)`).trim()).toBe('function');
    });
    it('takes our keys, and puts the notice into words only that browser can read', () => {
        const browser = createECDH('prime256v1');
        browser.generateKeys();
        const to = { endpoint: 'https://fcm.googleapis.com/fcm/send/1', keys: { p256dh: browser.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } };
        const how = { vapidDetails: { subject: 'https://descu.ai', ...pushKeys() }, TTL: 60, urgency: 'high' };
        const said = JSON.parse(inNode(`const lib = await import('web-push'); const r = await (lib.generateRequestDetails ? lib : lib.default).generateRequestDetails(${JSON.stringify(to)}, 'Hola', ${JSON.stringify(how)}); console.log(JSON.stringify({ method: r.method, to: r.endpoint, headers: r.headers, plain: r.body.toString('latin1').includes('Hola') }))`));
        expect(said).toMatchObject({ method: 'POST', to: to.endpoint, plain: false });
        expect(said.headers.Authorization).toMatch(/^vapid t=|^WebPush /);
        expect(said.headers.Authorization).toContain(pushKeys()!.publicKey);
    });
});
