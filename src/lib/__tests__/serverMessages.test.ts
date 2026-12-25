import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_MESSAGES, explain } from '../serverMessages';

const root = join(process.cwd(), 'api/_lib');
const read = (...files: string[]) => files.map(f => readFileSync(join(root, f), 'utf8')).join('\n');

/** What a person who buys, sells or writes can be told, taken from the code that says it. */
const refusals = (() => {
    const code = read(
        'controllers/orderController.ts', 'controllers/negotiationController.ts', 'controllers/shippingTalkController.ts', 'controllers/ratingController.ts',
        'controllers/productController.ts', 'controllers/paymentController.ts', 'controllers/stripeController.ts', 'domain/orders.ts', 'domain/orderStatus.ts',
        'services/orderTransitionService.ts', 'services/refundService.ts',
    );
    const said = [...code.matchAll(/(?:badRequest|notFound|forbidden|conflict)\((['`])(.+?)\1|new HttpError\(4\d\d, ?(['`])(.+?)\3|(?:blocked|error): (['`])(.+?)\5|return (['`])([A-Z][^'`]{12,})\7/g)]
        .map(m => m[2] ?? m[4] ?? m[6] ?? m[8]);
    return [...new Set(said)];
})();
/** Only seen by our own code or by the back office. */
const INTERNAL = /^(Nothing was paid online|User email is required|Conversation (must|does)|No such picture|Listing is |Latitude|Query too short|No Stripe account|Unavailable|Webhook)/;

describe('refusals of the server', () => {
    it('there is something to check', () => { expect(refusals.length).toBeGreaterThan(40); });
    it.each(refusals.filter(r => !INTERNAL.test(r)))('%s', message => {
        const says = message.replace(/\$\{[^}]*\}/g, 'x');
        for (const lang of ['es', 'zh'] as const) expect(explain(400, says, lang)).not.toBe('');
    });
    it('none of them is left over', () => {
        const all = [...refusals.map(r => r.replace(/\$\{[^}]*\}/g, 'x')), read('domain/orders.ts', 'controllers/chatController.ts', 'controllers/discoveryController.ts', 'controllers/verificationController.ts', 'controllers/assistantController.ts', 'controllers/promotionController.ts', 'controllers/moderationController.ts', 'controllers/aiController.ts', 'lib/http.ts')].join('\n');
        const lines = all.split(/\n|['`]/);
        const unused = SERVER_MESSAGES.filter(([says]) => !lines.some(l => says.test(l))).map(([says]) => String(says));
        expect(unused.filter(u => !/card was declined/.test(u))).toEqual([]);
    });
    it('says nothing in English on a Spanish or Chinese page', () => {
        for (const [, es, zh] of SERVER_MESSAGES) { expect(es).toMatch(/[.]$/); expect(zh).toMatch(/[。]$/); }
        expect(explain(400, 'Something nobody translated', 'es')).toBe('');
        expect(explain(500, 'boom', 'zh')).toMatch(/我们这边/);
    });
});
