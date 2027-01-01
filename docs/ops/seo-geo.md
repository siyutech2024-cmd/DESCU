# SEO / GEO surfaces

Everything a search engine, an assistant or another platform reads is generated from the database at the moment it is
read. A new product needs nothing: it has its page, its place in its category, its texts, its line in the sitemap, the
plain-text catalogue and the feeds as soon as it is on sale. The SPA mirrors the same texts and structured data.

## Pages

| Address | For crawlers | Notes |
| --- | --- | --- |
| `/`, `/como-funciona`, `/buy/{category}/in/{city}`, `/product/{id}` | `api/prerender.ts` | Static HTML + JSON-LD. `?lang=en\|zh` variants; canonical + hreflang per variant. Empty landing pages are `noindex,follow`; unknown slugs 404. |
| `/mayoreo`, `/mayoreo/c/{slug}` (paged with `?p=`), `/mayoreo/{code}` | `api/_lib/seo/wholesalePages.ts` | Category and group pages, 24 designs each; an empty category is `noindex`. |
| `/mayoreo?lista=…`, `/mayoreo?tienda=…&monto=…` | the same | Link previews for WhatsApp and Facebook; never indexed. |
| `/guias`, `/guias/{slug}`, `/mayoreo/t/{slug}` | `api/_lib/seo/contentPages.ts` | Guides and wholesale selections written in the back office. Only in Spanish: no other language is offered. |
| `/busco`, `/busco/{slug}` | the same | What people want to buy second-hand, with the requests of others (`Demand` in structured data) and what is on sale. |
| `/promo`, `/promo?p=2` | `promoPage` in `api/_lib/seo/contentPages.ts` | Promotions of other shops, five a page, each with the way to the shop. Every page is its own canonical and links to the others; one past the last is a 404. Only in Spanish; `noindex` and not in the sitemap while there is none. The schema lists the promotions (`ItemList`, without `Product` or `Offer`: other shops sell them) and our own goods. No menu leads there; `/guias` does, at its foot, and `/llms.txt` names it while there is something to read. |
| `/envios-y-devoluciones`, `/contacto`, `/terminos`, `/privacy-policy`, `/eliminar-cuenta` | built files (`scripts/readablePages.ts`) | The texts of `src/content`, written into the page itself for readers without JavaScript. Google's shop checks look for shipping, returns and contact; the numbers come from the same constants as the orders. |
| `/portada/{kind}/{slug}.jpg` | `api/_lib/services/coverService.ts` | The large picture of such a page, 1280 × 720, put together from the photos of its goods. Google Discover wants 1,200 pixels. |
| The same addresses for people | SPA (`src/app/MarketplaceApp.tsx`, `src/hooks/useSEO.tsx`) | `?lang=` is honoured by `LanguageProvider`. |

`vercel.json` sends crawler user agents to the function; the list of agents is the same in every rule (a test checks it).
Beware of words that in-app browsers of real people use as well: `[Pinterest/iOS]` is a person, `Pinterest/0.2` is not.

The page of a product asks for its data and its first photo from a few lines in `index.html`, while the app is still loading;
`src/lib/api/early.ts` hands the answer to the app. Change the addresses of those two requests in both places (a test compares them).

Of a single wholesale product only the Spanish page is indexed (the English and Chinese ones say `noindex`): a hundred
thousand goods in three languages are more pages than search engines read of a young shop. Crawlers get that page from
`glanceAt` (`wholesaleCatalogue.ts`), which asks the database for a few rows by number, always with an end to where it looks
(`wholesale_after` reads on to the end of the catalogue when a group has few goods ahead). On 2026-12-24 Googlebot read
fifty thousand of them in an hour, and `detailOf`, which compares names, kept the database busy without a pause.

Texts: `api/_lib/seo/site.ts` (facts, fees, how it works), `listingText.ts` (title, description, questions and structured
data of a second-hand listing, the same for people and crawlers), `wholesaleText.ts` (titles, descriptions, questions of
wholesale, written from today's goods), `wholesaleSchema.ts` and `schema.ts` (structured data). Names of categories that
need their surroundings to be understood are written out in `FULL` in `wholesaleText.ts`.

Offers carry what sending costs, the days until it arrives (`shippingDetails` in `schema.ts`) and the return policy. Settings
in Merchant Center and Search Console win over all of this: whoever changes a rule changes it in `src/content`, here and there.
Versions of a design are only tied together (`isVariantOf`) where every one of them says what it differs in (`differenceOf` in
`wholesaleSchema.ts`): size, colour, else the words that differ in the names. Google drops a product whose group varies by
colour and that has no colour. Bar codes are left out on purpose: with them anybody finds the supplier.

A listing page says only what the listing says. How it changes hands comes from `delivery_type`; new or used from
`condition`, else from plain words of the seller (`api/_lib/domain/condition.ts`), else it is left out. Never fill in
"used" or "ships": assistants repeat it. The category in structured data stays Spanish in every language, because Google
refuses one without Latin letters. Coordinates leave the server rounded to about a kilometre.

## Written pages

后台 “文章和页面” (`src/admin/pages/ContentPages.tsx`) writes them into `site_pages`; `pageService.ts` puts them together.

- `guia`: an article. `busco`: one thing people want to buy second-hand. `tema`: chosen wholesale goods.
- The text is a small Markdown (`api/_lib/domain/pageText.ts`). Lines in `{{…}}` are goods of today with today's price, so a
  text never goes stale: `{{mayoreo: peluches, 8}}` (a slug or words), `{{codigos: M-0001 M-0002, calcetines}}` (these, and the way on to a slug or a search; one that
  has sold out is replaced by another from there), `{{cuenta: M-0001, 35}}` (what is
  left when a piece sells for 35), `{{lista: papeleria, 3000}}` (a first order for a budget), `{{surtido: M-0001.12 M-0002.24}}` (one put together by hand; what has sold out is left out), `{{usado: "iphone 13", 6}}`,
  `{{busco: iphone-13-usado}}`. A line there is nothing for today shows nothing.
- 导入 takes a file with a list of pages (`SitePageInput` in `src/admin/types/admin.ts`) and makes drafts of them; what is
  published already stays as it is.
- A draft is seen by nobody. A page with a day in the future appears by itself on that day; the hourly round tells search engines.
- 助手先写一稿 (`draftService.ts`) writes from goods we really have. Somebody reads it before it goes out; 看中文 in the editor shows what it
  says in Chinese, which is kept nowhere.
- Ideas: 热词 (`hotService.ts`) reads the public feed of Google Trends for Mexico every four hours and says how much of it we
  have; next to it, what our own visitors looked for and did not find.
- Every morning `dailyDraft.ts` picks one subject (rising words we have goods for, the next holiday, what people type into
  Google, what visitors missed) and leaves a draft. It never publishes, never repeats a subject, and rests while twelve
  drafts are unread. The switch is on the same page of the back office (`system_settings.daily_draft`).
- Links to them stand on the front page, on the wholesale category and product pages of their subject and in one another.

Promotions of other shops (`/promo`, `promoService.ts`) are one list in `system_settings` (`promos`), written in 后台 促销页 one by one
or several at once. One line each: name, price, shop, last day, the shop's own link and picture, and codes of our own goods of the kind,
which fill the two rows below. What ends first stands first; without a last day a line is shown for a week after the price was seen.
Five stand on a page (`PER_PAGE`), with the goods of these five below; the last five that have ended stand on the last page.
The same link written down again changes the line instead of doubling it. Links and pictures of sites that collect the offers of others
are refused, and what only counts visits is cut off the links. The words are ours, never copied; nothing says that our goods are of the same brand.

Requests (`buy_requests`, `requestController.ts`): anybody can post one, without an account with a WhatsApp number or an e-mail
that only the back office sees. `requestService.ts` compares them with new listings every hour; members hear of it in DESCU,
the others are told by hand from 后台 求购. Links, numbers and forbidden goods are refused in the text. A listing counts, here and
under "En venta ahora", when its title names the thing itself (`isThing`): a laptop cover is no laptop.

## Files for machines

| Address | Source | Notes |
| --- | --- | --- |
| `/sitemap.xml` → `/sitemap-paginas.xml`, `/sitemap-articulos-{n}.xml`, `/sitemap-mayoreo-{n}.xml` | `api/sitemap.ts` | An index and parts of 2,000 pages. `lastmod` is the day something really changed; raise `STATIC_LASTMOD` when a template changes, `LISTING_PAGES` when the texts of all listings do, `WHOLESALE_DATA` when only the structured data of all wholesale products does. |
| `/llms.txt` | `api/_lib/seo/llms.ts` | The quotable facts, with the numbers of today. Keep the fixed ones in step with `site.ts`. Addresses are Markdown links, as llmstxt.org asks (PageSpeed checks it under "Agentic Browsing"). |
| `/robots.txt` | `public/` | A fixed file. |
| `/llms-full.txt`, `/llms-mayoreo.txt`, `/llms-mayoreo-{slug}.txt` | `api/llms-full.ts` | Plain-text catalogue: second-hand, wholesale categories, every product of one category. |
| `/rss.xml`, `/rss-mayoreo.xml`, `/rss-mayoreo-{slug}.xml`, `/rss-guias.xml` | `api/rss.ts` | What is new. Pinterest makes a pin of every entry. |
| `/feeds/google-mayoreo.xml`, `/feeds/meta-mayoreo.xml`, `/feeds/openai-mayoreo.jsonl`, `/feeds/openai-mayoreo.jsonl.gz`, `/feeds/openai-mayoreo-seleccion.jsonl.gz`, `/feeds/{google,meta}-mayoreo-{slug}.xml`, `/feeds/google-usado.xml`, `/feeds/meta-usado.xml` | `api/feed.ts`, `api/_lib/seo/feeds.ts` | Product feeds. The price is the smallest order; the link says where it was put. `google-usado.xml` holds only what can be paid online and sent: Google shows nothing else. |

One answer of a Vercel function may have 4.5 MB: bigger feeds go out compressed (`lib/bigAnswer.ts`).

ChatGPT's Business Hub ("Products", "Use a hosted URL") takes `.jsonl.gz`, `.csv` or `.parquet`, not a plain `.jsonl`. It starts with `openai-mayoreo-seleccion.jsonl.gz`: up to 160 products of each group in `CHATGPT_GROUPS` (`seo/feeds.ts`), the same ones every day. For the whole catalogue give it `openai-mayoreo.jsonl.gz`.

Names say nothing about pictures: on 2027-01-01 the pictures of the first 200 of every group were looked at, and `seo/chatgptGoods.ts` holds what has to stay away (somebody's character, team or brand) and the plush toys that are nobody's. To add a group or raise the number, look at its pictures first and add what you find.

## The way into ChatGPT

- `https://chatgpt.com/b/descu-ai` is DESCU's own chat, made under "Share" in the Business Hub. It asks for a ChatGPT account.
- `/chatgpt` leads there. `/chatgpt/{shop}` (the shop types of `domain/shops.ts`: `papeleria`, `abarrotes`, …) opens ChatGPT with the question already written and works without an account; the question names `/mayoreo?tienda={shop}&monto=2700`, where the order comes from one warehouse. Both are in `domain/askChatGPT.ts`; the words can change without printing an address again.
- Articles about goods to sell end with a line that leads to the address of their kind of shop.
- The list page for crawlers (`/mayoreo?tienda=…`, `?lista=…`) links every product and names the warehouse, because ChatGPT reads it out.
- 后台 数据分析 → ChatGPT (`services/chatgptService.ts`): who came from there, and before that how often a short address was taken and how often ChatGPT read a page for somebody (user agent `ChatGPT-User`; what Vercel answers from its cache does not pass, so there are more). These are rows of `site_events` with side `gpt` and no visitor. Its table of ways tells an answer (`utm_source=chatgpt.com`, which ChatGPT adds by itself) from the connected goods (`utm_medium=catalogo`) and from an advertisement (`utm_medium=anuncio`; in the Ads Manager, under “Advanced”, the tracking parameters are `utm_source=chatgpt.com&utm_medium=anuncio&utm_campaign={campaign_id}&utm_content={ad_id}`). The plugin counts nothing: it promises to store nothing. How often DESCU was named or talked to, only the Business Hub knows.

## Telling search engines

`api/_lib/services/indexing.ts` uses IndexNow (Bing, which ChatGPT search and Copilot build on, Yandex and others; key file in `public/`).

- Second-hand: when a listing is approved. Before that its page does not exist for crawlers.
- Wholesale: after every change in the back office, with the pages of its group and category.
- Every hour (`/api/cron/announce`): whatever changed in the last 70 minutes, however it changed.
- Once after the texts of all wholesale pages changed: raise `WHOLESALE_PAGES` in `indexing.ts`, and the next hour tells about every page.
- Google has no such door for shops and reads the sitemap.
- Assistants: the Gemini app builds on Google Search, Copilot and ChatGPT search on Bing among others. Meta AI (`meta-webindexer`) and
  Grok have no form to submit a site; their crawlers are let in by `robots.txt` and get the static pages.

## Marketing

Links made in the back office (批发推广) carry `utm_source`, `utm_medium`, `utm_campaign`; posts written by hand add `utm_content`, one word per post.
`src/lib/cameFrom.ts` keeps the last one for 30 days on the device and an order says it in `history[0].from`: `facebook / grupo / 2000-pesos / calcetines`.
Every kind of reader is led to what they came for: small money to a list that is ready (`/mayoreo?lista=…` or `?tienda=…&monto=…`, the amount without shipping),
no money to `/mayoreo/socios`, used things to `/busco/{slug}` or `/?sell=1`. What partners send, and to whom, is in `api/_lib/domain/partnerMessages.ts`. The site's own numbers are in the back office under 数据分析 (docs/ops/search-and-ranking.md). Google Analytics gets `view_item`, `add_to_cart`,
`mayoreo_proposal` and `generate_lead` (`src/lib/track.ts`). Codes with which Pinterest, Meta or Bing check that the site
is ours are pasted in the back office, kept in `system_settings.site_verification` and shown in the head of `/`.

## Adding things

- A city: append to `SEO_CITIES` in `cities.ts` with its `patterns` (lowercase, `_` for accented letters, metro municipalities).
- A wholesale group: add it in `api/_lib/domain/wholesaleGroups.ts`. Its id is its address and is never changed or reused.
- Words people search with: `api/_lib/domain/wholesaleThings.ts` (docs/ops/search-and-ranking.md).

Tests: `pages.test.ts`, `pageText.test.ts`, `dailyDraft.test.ts`, `seo.prerender.test.ts`, `listingText.test.ts`, `seo.wholesale.test.ts`, `wholesaleGroups.test.ts`, `wholesaleShelf.test.ts`, `wholesaleCatalogue.test.ts`.
