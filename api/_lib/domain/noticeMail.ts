import type { EventLang } from './orderEvents.js';

/** One e-mail: what happened, what it is about and one button. Plain enough to be read by every mail program. */
export interface Mail {
    lang: EventLang;
    /** What happened, in a few words. */
    title: string;
    text: string;
    /** The thing it is about. */
    product?: string | null;
    image?: string | null;
    button: string;
    url: string;
    /** Turns these e-mails off without signing in. */
    stopUrl: string;
    /** More lines, one for each chat that waits. */
    lines?: string[];
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FOOT: Record<EventLang, { why: string; stop: string }> = {
    es: { why: 'Te escribimos porque tienes una cuenta en DESCU.', stop: 'No recibir estos correos' },
    en: { why: 'You get this because you have a DESCU account.', stop: 'Stop these e-mails' },
    zh: { why: '你有 DESCU 账号，所以收到这封邮件。', stop: '不再接收' },
};
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export const subjectOf = (m: Pick<Mail, 'title' | 'product'>): string => cut([m.title, m.product].filter(Boolean).join(': ').replace(/\s+/g, ' '), 90);

export const mailText = (m: Mail): string =>
    [m.title, m.product, '', m.text || null, ...(m.lines ?? []), '', `${m.button}: ${m.url}`, '', FOOT[m.lang].why, `${FOOT[m.lang].stop}: ${m.stopUrl}`].filter(l => l != null).join('\n');

export const mailHtml = (m: Mail): string => {
    const foot = FOOT[m.lang];
    const picture = m.image && /^https:\/\//.test(m.image)
        ? `<td width="76" style="padding:0 14px 0 0;vertical-align:top"><img src="${esc(m.image)}" width="76" height="76" alt="" style="display:block;width:76px;height:76px;border-radius:14px;object-fit:cover;background:#f3f1f5"></td>` : '';
    const thing = m.product || picture
        ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr>${picture}<td style="vertical-align:middle;font-size:15px;line-height:21px;font-weight:600;color:#16131a">${esc(m.product ?? '')}</td></tr></table>` : '';
    const lines = (m.lines ?? []).map(l => `<p style="margin:0 0 10px;padding:12px 16px;border-radius:14px;background:#f3f1f5;font-size:15px;line-height:22px;color:#16131a">${esc(l)}</p>`).join('');
    return `<!doctype html><html lang="${m.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subjectOf(m))}</title></head>
<body style="margin:0;padding:0;background:#ffffff"><div style="display:none;max-height:0;overflow:hidden">${esc(m.text)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;font-family:system-ui,-apple-system,'Segoe UI',Roboto,'PingFang SC','Noto Sans SC',sans-serif;color:#16131a;text-align:left"><tr><td>
<p style="margin:0 0 26px"><a href="https://descu.ai" style="text-decoration:none;color:#111827;font-size:22px;font-weight:900;letter-spacing:-1px"><img src="https://descu.ai/logo-512.png" width="34" height="34" alt="" style="vertical-align:middle;border-radius:9px;margin-right:9px">DESCU</a></p>
<h1 style="margin:0 0 10px;font-size:25px;line-height:32px;font-weight:700">${esc(m.title)}</h1>
${m.text ? `<p style="margin:0 0 20px;font-size:16px;line-height:24px;color:#403b47">${esc(m.text)}</p>\n` : ''}${thing}${lines}<p style="margin:8px 0 30px"><a href="${esc(m.url)}" style="display:inline-block;padding:15px 26px;border-radius:26px;background:#16131a;color:#ffffff;font-size:16px;line-height:20px;font-weight:700;text-decoration:none">${esc(m.button)}</a></p>
<p style="margin:0;padding-top:16px;border-top:1px solid #e7e4ea;font-size:13px;line-height:19px;color:#6b6572">${foot.why} <a href="${esc(m.stopUrl)}" style="color:#6b6572">${foot.stop}</a></p>
</td></tr></table></td></tr></table></body></html>`;
};
