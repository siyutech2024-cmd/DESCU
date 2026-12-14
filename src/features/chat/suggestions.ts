import { parseAmount } from '../discovery/intent';

// Parse only the user's unsent text. Never infer a time of day for an ambiguous hour.
export function meetingOptions(message: string, now = new Date()): string[] {
  const day = /(?:\bmañana\b|\btomorrow\b|明天)/i.test(message)
    ? 1
    : /(?:\bhoy\b|\btoday\b|今天)/i.test(message)
      ? 0
      : null;
  if (day === null || /pasado mañana|day after tomorrow|后天/i.test(message)) return [];
  const m = message.match(
    /(?:\ba las?\s*|\bat\s*|(?:今天|明天)\s*(?:上午|下午|晚上)?\s*|(?=\b\d\d?:\d\d))([01]?\d|2[0-3])(?::([0-5]\d)|点(半)?)?\s*(am|pm|de la tarde|de la mañana|de la noche)?(?!\d|:)/i,
  );
  if (!m) return [];
  const h = Number(m[1]),
    minutes = m[3] ? 30 : Number(m[2] || 0);
  const pm = /pm|tarde|noche|下午|晚上/i.test(m[0]),
    am = /am|de la mañana|上午/i.test(m[0]);
  if ((pm || am) && (h === 0 || h > 12)) return [];
  const hours = pm
    ? [(h % 12) + 12]
    : am
      ? [h % 12]
      : h > 12 || h === 0 || m[1].startsWith('0')
        ? [h]
        : [h % 12, (h % 12) + 12];
  return hours
    .map((hour) => {
      const when = new Date(now);
      when.setDate(when.getDate() + day);
      when.setHours(hour, minutes, 0, 0);
      return when;
    })
    .filter((d) => d > now)
    .map((d) => d.toISOString());
}

export function offeredAmount(message: string) {
  const m = message.match(/(?:\$|\bofrezco\b|\boffer\b|出价)\s*\$?\s*([\d.,]+)/i);
  if (!m) return;
  const amount = parseAmount(m[1]);
  return amount > 0 && amount <= 1e8 ? String(amount) : undefined;
}
