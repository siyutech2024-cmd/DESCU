/** "55 4585 4886", "+52 1 55…" → 525545854886. Ten digits are a number in Mexico. Null: not a telephone. */
export const phoneOf = (text: string): string | null => {
    if (!/^[\d\s().+-]+$/.test(text)) return null;
    const digits = text.replace(/\D/g, '').replace(/^00/, '');
    if (digits.length === 10) return `52${digits}`;
    if (/^521\d{10}$/.test(digits)) return `52${digits.slice(3)}`;
    return digits.length >= 11 && digits.length <= 15 ? digits : null;
};
/** What somebody leaves to hear of something: a WhatsApp number or an e-mail address. Null: neither. */
export const contactOf = (text: string): { contact: string; kind: 'whatsapp' | 'email' } | null => {
    const said = text.trim(), phone = phoneOf(said);
    if (phone) return { contact: phone, kind: 'whatsapp' };
    return said.length <= 120 && /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i.test(said) ? { contact: said.toLowerCase(), kind: 'email' } : null;
};
