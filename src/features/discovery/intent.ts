import { commonWords } from './commonThings';

export type Criteria = {
  q: string;
  /** What else matters, in the person's words: "bonita", "para niña", "好看的". */
  wish?: string;
  min_price?: number;
  max_price?: number;
  radius_km?: number;
  delivery?: 'shipping' | 'meetup';
  sort?: 'recommended' | 'newest' | 'nearest' | 'price_asc' | 'price_desc';
};
export const parseAmount = (s: string) =>
  Number(
    s
      .replace(/[.,]+$/, '')
      .replace(/,(?=\d{3}\b)/g, '')
      .replace(',', '.'),
  );

const ASKING =
  /^(?:(?:hola|oye|por favor|hi|hey|please)\s+)*(?:(?:estoy|ando|i'm|i am)\s+)?(?:(?:me\s+)?(?:busco|buscando|interesa(?:r[ií]a)?|gustar[ií]a|(?:quiero|quisiera|necesito|ocupo)(?:\s+(?:comprar|encontrar|conseguir|ver))?)|buscar|comprar|find(?:\s+me)?|looking\s+for|(?:i\s+want|i'd\s+like|i\s+need)(?:\s+to\s+(?:buy|find))?|buy|show\s+me)\s+(?:(?:un|una|unos|unas|el|la|los|las|a|an|some|the)\s+)?/i;
const ASKING_ZH =
  /^(?:你好|请|麻烦)?(?:你)?(?:能不能|可以|可不可以)?(?:帮我|给我)?(?:我)?(?:想要?|需要|打算|要)?(?:买|找|看看|搜索?|有没有|有)?(?:到)?(?:[一几两](?:个|台|部|辆|件|双|条|把|只|张|些|点|款|本|套)|个|辆|部|件|双|台(?=电脑|电视|电扇|空调|冰箱|洗衣机|打印机|手机|笔记本|相机|游戏机|平板|咖啡机|微波炉))?/;
/** Taste and condition: they matter to the person but no listing is found by them. */
const TASTE =
  /^(?:bonit|lind|hermos|bell|chid|barat|econ[oó]mic|buen|mejor|usad|nuev|segund|cute|nice|good|pretty|beautiful|cheap|affordable|used|second-?hand)(?:[oa]s?|a|o|es|er|est|os|as)?$/i;
const TASTE_ZH = /^(?:非常|很|比较|稍微|又)?(?:好看|漂亮|便宜|实惠|划算|不错|好|新|旧|二手|可爱|时尚|高级|干净|合适)(?:又(?:好看|漂亮|便宜|实惠|新|干净))?的?/;
const CHEAP = /\b(?:barat[oa]s?|econ[oó]mic[oa]s?|cheap(?:est|er)?|affordable)\b|便宜|实惠|划算/i;

/** "给女儿买个自行车": who it is for comes first in Chinese. */
const FOR_ZH = /^(给[^买找挑选]{1,8})(?:买|找|挑|选)(?:一?[个辆台部件双条把只张些款])?(.+)$/;

/** "una bici bonita" → bici + bonita; "好看的自行车" → 自行车 + 好看的. */
const thingAndWish = (said: string): { thing: string; wish: string } => {
  if (/[\u4e00-\u9fff]/.test(said)) {
    let rest = said.replace(/\s+/g, '').replace(ASKING_ZH, '');
    // In Chinese everything before the last 的 describes the thing.
    const at = rest.lastIndexOf('的');
    let wish = '';
    if (at > 0 && at < rest.length - 1) {
      // "给女儿买个好看的" → 给女儿，好看的
      wish = rest.slice(0, at + 1).replace(FOR_ZH, (all, who, how) => (how === '的' ? all : `${who}，${how}`));
      rest = rest.slice(at + 1);
    } else {
      const taste = rest.match(TASTE_ZH)?.[0] ?? '';
      if (taste && taste.length < rest.length) {
        wish = taste;
        rest = rest.slice(taste.length);
      }
    }
    return { thing: (rest || said).slice(0, 120), wish: wish.slice(0, 60) };
  }
  const words = said.replace(ASKING, '').replace(/^(?:un|una|unos|unas|el|la|los|las|a|an|some|the)\s+(?=\S)/i, '').split(' ').filter(Boolean);
  const isTaste = (w: string) => TASTE.test(w);
  const thing = words.filter((w) => !isTaste(w)).join(' ').replace(/\s+(?:y|e|and)$/i, '').replace(/^(?:y|and)\s+/i, '').trim();
  const wish = words.filter(isTaste).join(' ');
  return thing ? { thing: thing.slice(0, 120), wish: wish.slice(0, 60) } : { thing: '', wish: wish.slice(0, 60) };
};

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
  const { thing, wish } = thingAndWish(
    q
      .replace(/[,，。?!¿！、]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  result.q = thing;
  if (wish) result.wish = wish;
  if (!result.sort && CHEAP.test(text)) result.sort = 'price_asc';
  return result;
}

/** Conditions the device cannot turn into a filter, and amounts in words: the assistant reads those. */
const HARD = /\d|\b(?:mil|cien|ciento|doscientos|trescientos|cuatrocientos|quinientos|seiscientos|setecientos|ochocientos|novecientos|pesos?|menos|m[aá]s|m[aá]ximo|m[ií]nimo|cerca|lejos|entre|hundred|thousand|less|more|near|close|between|under|over|no|sin|without|not|o|or)\b|[百千万块元近远不没或]/i;
/** What Spanish and English say after the thing: "bici para mi hija", "a bike for my daughter". */
const AFTER = /^(.+?)\s+((?:para|pa|con|de color|color|que|for|with|that)\s.+)$/i;

/**
 * A request the device can read by itself, so nobody waits for it: a common thing, with taste, price,
 * place and who it is for. null when any of it is left unread.
 */
export const readAlone = (text: string): Criteria | null => {
  const read = parseIntent(text);
  if (!read.q) return null;
  if (commonWords(read.q).length > 0) return read.wish && HARD.test(read.wish) ? null : read;
  const latin = read.q.match(AFTER);
  const chinese = read.q.match(FOR_ZH);
  const [thing, rest] = latin ? [latin[1], latin[2]] : chinese ? [chinese[2], chinese[1]] : [];
  if (!thing || !rest) return null;
  const inner = chinese ? parseIntent(thing) : { q: thing, wish: undefined };
  if (commonWords(inner.q).length === 0 || HARD.test(rest)) return null;
  const wish = (chinese ? [rest, inner.wish] : [read.wish, rest]).filter(Boolean).join(chinese ? '，' : ' ').slice(0, 60);
  return { ...read, q: inner.q, wish };
};

const TALK =
  /[$¿?¡!,，。]|\b(?:quiero|quisiera|busco|buscando|necesito|ocupo|me|mi|para|algo|que|un[ao]?s?|con|sin|menos|m[aá]s|barat\w*|bonit\w*|cerca|want|need|looking|for|some|something|my|cheap\w*|nice|near|under|with|the|a|pesos?|km)\b|[我你想要买找给个的有没吗便宜近]/i;
/** "bicicleta", "iPhone 13", "耳机": a thing and nothing else, so there is nothing to work out. */
export const isPlainThing = (text: string): boolean => {
  const t = text.trim();
  return t.length > 0 && t.length <= 40 && t.split(/\s+/).length <= 3 && !TALK.test(t);
};

/** The wish is about how it looks, so the photos have to be looked at, not only read about. */
export const aboutLooks = (wish = ''): boolean =>
  /\b(?:bonit|lind|hermos|bell|chid|cute|pretty|beautiful|nice|good.?looking|elegant|modern|vintage|retro|minimal|color|colour|roj|azul|verde|amarill|negr|blanc|ros[ai]|morad|gris|caf[eé]|naranja|dorad|platead|red|blue|green|yellow|black|white|pink|purple|gr[ae]y|brown|orange|gold|silver|stripe|flor|flower)/i.test(wish) ||
  /看|漂亮|美|可爱|时尚|高级|复古|简约|色|花|款式|样子/.test(wish);

/** Everything asked for, in one line, for the assistant that reads the results. */
export const wantedInWords = (v: Criteria): string =>
  [
    v.q, v.wish,
    v.min_price && `min ${v.min_price} MXN`, v.max_price && `max ${v.max_price} MXN`,
    v.sort === 'price_asc' && 'the cheapest that is worth it', v.sort === 'nearest' && 'close by', v.sort === 'newest' && 'recently listed',
    v.delivery === 'shipping' && 'must ship', v.delivery === 'meetup' && 'in person',
  ].filter(Boolean).join(', ');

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
  if (v.wish) p.set('w', v.wish);
  if (v.min_price) p.set('min', String(v.min_price));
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
      wish: (p.get('w') ?? '').trim().slice(0, 60) || undefined,
      min_price: number('min', 1e8),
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
