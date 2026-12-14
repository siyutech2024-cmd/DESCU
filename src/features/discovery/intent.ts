export type Criteria = {
  q: string;
  max_price?: number;
  radius_km?: number;
  delivery?: 'shipping' | 'meetup';
  sort?: 'newest' | 'nearest' | 'price_asc' | 'price_desc';
};
export const parseAmount = (s: string) =>
  Number(
    s
      .replace(/[.,]+$/, '')
      .replace(/,(?=\d{3}\b)/g, '')
      .replace(',', '.'),
  );
export function parseIntent(text: string): Criteria {
  const result: Criteria = { q: '' };
  let q = text
    .trim()
    .replace(
      /(?:a\s+|en\s+|within\s+|hasta\s+|不到|半径|不超过)?(\d+(?:[.,]\d+)?)\s*(?:km\b|kil[oó]metros?\b|公里|千米)(?:以内|内)?/gi,
      (_, v) => {
        const km = parseAmount(v);
        if (km > 0 && km <= 20000) result.radius_km = km;
        return ' ';
      },
    );
  q = q.replace(
    /(?:hasta|por menos de|menos de|m[aá]ximo|under|up to|below|预算|不超过|低于|≤|\$)\s*(?:mxn?\s*)?\$?\s*([\d.,]+)(?:\s*(?:pesos|mxn|比索|元))?|([\d.,]+)\s*(?:比索|元)?以内/gi,
    (_, a, b) => {
      const amount = parseAmount(a || b);
      if (amount > 0 && amount <= 1e8) result.max_price = amount;
      return ' ';
    },
  );
  q = q
    .replace(
      /(?:solo\s+)?(?:entrega en persona|en persona|para recoger|recoger|pickup|pick up|meetup|自提|面交|当面交易)/gi,
      () => {
        result.delivery = 'meetup';
        return ' ';
      },
    )
    .replace(/(?:con env[ií]o|shipping|寄送|邮寄)/gi, () => {
      result.delivery = 'shipping';
      return ' ';
    });
  result.q = q
    .replace(
      /^(?:(?:busco|quiero|necesito|buscar|find|looking for|show me)\s+(?:(?:un|una|unos|unas|a|an)\s+)?|我想买|帮我找|我要买|找)/i,
      '',
    )
    .replace(/[,，。?!¿！、]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return result;
}
