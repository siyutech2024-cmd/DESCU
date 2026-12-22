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
      /^(?:(?:busco|(?:quiero|quisiera|necesito)(?:\s+(?:comprar|encontrar))?|buscar|comprar|find|looking for|(?:i want|i'd like|i need)(?:\s+to\s+buy)?|buy|show me)\s+(?:(?:un|una|unos|unas|a|an|some)\s+)?|我?想?要?买(?:个|一个|一台|一部|辆|一辆)?|帮我找(?:个|一个)?|找(?:个|一个)?)/i,
      '',
    )
    .replace(/[,，。?!¿！、]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return result;
}

/** What somebody typing into the one text field wants: find something, sell something, or stock a shop. */
export type Wish = 'buy' | 'sell' | 'wholesale';
export const wishOf = (text: string): Wish => {
  if (/\b(?:mayoreo|al por mayor|wholesale|bulk|surtir|resurtir)\b|批发|进货|拿货/i.test(text)) return 'wholesale';
  // "busco quien venda…" is a buyer talking about sellers.
  if (/^\W*(?:(?:quiero|quisiera|necesito|voy a|me gustar[ií]a|i want to|i'd like to|i need to)\s+)?(?:vendo|vender|sell|selling)\b|^\W*(?:我?想?要?)(?:卖|出售|转让)/i.test(text)) return 'sell';
  return 'buy';
};

const SORTS = ['newest', 'nearest', 'price_asc', 'price_desc'] as const;

/** A search is a link: it can be shared, reloaded and returned to with the back button. */
export function searchPath(v: Criteria, category = 'all'): string {
  const p = new URLSearchParams();
  if (v.q) p.set('q', v.q);
  if (v.max_price) p.set('max', String(v.max_price));
  if (v.radius_km) p.set('km', String(v.radius_km));
  if (v.delivery) p.set('d', v.delivery);
  if (v.sort) p.set('sort', v.sort);
  if (category !== 'all') p.set('cat', category);
  const query = p.toString();
  return '/buscar' + (query ? '?' + query : '');
}

export function searchFromParams(p: URLSearchParams): { value: Criteria; category: string } {
  const number = (key: string, max: number) => {
    const n = Number(p.get(key));
    return Number.isFinite(n) && n > 0 && n <= max ? n : undefined;
  };
  const delivery = p.get('d');
  const sort = SORTS.find((s) => s === p.get('sort'));
  return {
    value: {
      q: (p.get('q') ?? '').trim().slice(0, 120),
      max_price: number('max', 1e8),
      radius_km: number('km', 20000),
      delivery: delivery === 'shipping' || delivery === 'meetup' ? delivery : undefined,
      sort,
    },
    category: p.get('cat') || 'all',
  };
}

const ASKED = /(?:[\s,，]*\b(?:en|por|a|for|at)\s+)?(?:(?:mxn?|us)?\$\s*(\d[\d.,]*)(?:\s*(?:pesos|mxn)\b)?|(\d[\d.,]*)\s*(?:pesos\b|mxn\b|比索|元|块))|\s+(?:en|por|for|at)\s+(\d[\d.,]*)\s*$/i;

/** "Vendo mi bici Trek en 2,000 pesos" → what it is and what the person wants for it. */
export const sellOffer = (text: string): { title: string; price?: number } => {
  let price: number | undefined;
  const rest = text.replace(ASKED, (_, a, b, c) => {
    const n = parseAmount(a || b || c);
    if (!(n > 0 && n <= 1e8)) return _;
    price = n;
    return ' ';
  });
  return { title: sellSubject(rest.replace(/\s+/g, ' ')), ...(price ? { price } : {}) };
};

/** "Quiero vender mi bici Trek" → "bici Trek": a first title for the listing. */
export const sellSubject = (text: string): string =>
  text
    .trim()
    .replace(/^\W*(?:(?:quiero|quisiera|necesito|voy a|me gustar[ií]a|i want to|i'd like to|i need to)\s+)?(?:vendo|vender|sell|selling)\b\s*/i, '')
    .replace(/^\W*(?:我?想?要?)(?:卖掉?|出售|转让)(?:我的|一个|一台|一部|个)?/i, '')
    .replace(/^(?:mis?|un|una|unos|unas|el|la|los|las|my|an?|the|some)\s+/i, '')
    .replace(/[.!。！]+$/, '')
    .trim()
    .slice(0, 80);

/**
 * What a search becomes after somebody types into the text field. Words that name a thing start over
 * (an old price limit would silently hide the new thing); words that only add a condition refine.
 */
export const nextSearch = (current: Criteria, found: Criteria): Criteria => {
  const said = Object.fromEntries(Object.entries(found).filter(([, v]) => v !== undefined && v !== '')) as Partial<Criteria>;
  if (said.q) return { ...(current.radius_km ? { radius_km: current.radius_km } : {}), ...said, q: said.q };
  return { ...current, ...said };
};
