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
| The same addresses for people | SPA (`src/app/MarketplaceApp.tsx`, `src/hooks/useSEO.tsx`) | `?lang=` is honoured by `LanguageProvider`. |

`vercel.json` sends crawler user agents to the function; the list of agents is the same in every rule (a test checks it).
Beware of words that in-app browsers of real people use as well: `[Pinterest/iOS]` is a person, `Pinterest/0.2` is not.

Of a single wholesale product only the Spanish page is indexed (the English and Chinese ones say `noindex`): a hundred
thousand goods in three languages are more pages than search engines read of a young shop. Crawlers get that page from
`glanceAt` (`wholesaleCatalogue.ts`), which asks the database for a few rows by number. On 2026-12-24 Googlebot read
fifty thousand of them in an hour, and `detailOf`, which compares names, kept the database busy without a pause.

Texts: `api/_lib/seo/site.ts` (facts, fees, how it works), `listingText.ts` (title, description, questions and structured
data of a second-hand listing, the same for people and crawlers), `wholesaleText.ts` (titles, descriptions, questions of
wholesale, written from today's goods), `wholesaleSchema.ts` and `schema.ts` (structured data). Names of categories that
need their surroundings to be understood are written out in `FULL` in `wholesaleText.ts`.

A listing page says only what the listing says. How it changes hands comes from `delivery_type`; new or used from
`condition`, else from plain words of the seller (`api/_lib/domain/condition.ts`), else it is left out. Never fill in
"used" or "ships": assistants repeat it. The category in structured data stays Spanish in every language, because Google
refuses one without Latin letters. Coordinates leave the server rounded to about a kilometre.

## Files for machines

| Address | Source | Notes |
| --- | --- | --- |
| `/sitemap.xml` → `/sitemap-paginas.xml`, `/sitemap-articulos-{n}.xml`, `/sitemap-mayoreo-{n}.xml` | `api/sitemap.ts` | An index and parts of 2,000 pages. `lastmod` is the day something really changed; raise `STATIC_LASTMOD` when a template changes, `LISTING_PAGES` when the texts of all listings do. |
| `/llms.txt` | `api/_lib/seo/llms.ts` | The quotable facts, with the numbers of today. Keep the fixed ones in step with `site.ts`. |
| `/robots.txt` | `public/` | A fixed file. |
| `/llms-full.txt`, `/llms-mayoreo.txt`, `/llms-mayoreo-{slug}.txt` | `api/llms-full.ts` | Plain-text catalogue: second-hand, wholesale categories, every product of one category. |
| `/rss.xml`, `/rss-mayoreo.xml`, `/rss-mayoreo-{slug}.xml` | `api/rss.ts` | What is new. Pinterest makes a pin of every entry. |
| `/feeds/google-mayoreo.xml`, `/feeds/meta-mayoreo.xml`, `/feeds/openai-mayoreo.jsonl`, `/feeds/{google,meta}-mayoreo-{slug}.xml`, `/feeds/google-usado.xml`, `/feeds/meta-usado.xml` | `api/feed.ts`, `api/_lib/seo/feeds.ts` | Product feeds. The price is the smallest order; the link says where it was put. |

One answer of a Vercel function may have 4.5 MB: bigger feeds go out compressed (`lib/bigAnswer.ts`).

## Telling search engines

`api/_lib/services/indexing.ts` uses IndexNow (Bing, which ChatGPT search and Copilot build on, Yandex and others; key file in `public/`).

- Second-hand: when a listing is approved. Before that its page does not exist for crawlers.
- Wholesale: after every change in the back office, with the pages of its group and category.
- Every hour (`/api/cron/announce`): whatever changed in the last 70 minutes, however it changed.
- Once after the texts of all wholesale pages changed: raise `WHOLESALE_PAGES` in `indexing.ts`, and the next hour tells about every page.
- Google has no such door for shops and reads the sitemap.

## Marketing

Links made in the back office (批发推广) carry `utm_source`, `utm_medium`, `utm_campaign`. `src/lib/cameFrom.ts` keeps the last
one for 30 days on the device and an order says it in `history[0].from`. The site's own numbers are in the back office under 数据分析 (docs/ops/search-and-ranking.md). Google Analytics gets `view_item`, `add_to_cart`,
`mayoreo_proposal` and `generate_lead` (`src/lib/track.ts`). Codes with which Pinterest, Meta or Bing check that the site
is ours are pasted in the back office, kept in `system_settings.site_verification` and shown in the head of `/`.

## Adding things

- A city: append to `SEO_CITIES` in `cities.ts` with its `patterns` (lowercase, `_` for accented letters, metro municipalities).
- A wholesale group: add it in `api/_lib/domain/wholesaleGroups.ts`. Its id is its address and is never changed or reused.
- Words people search with: `api/_lib/domain/wholesaleThings.ts` (docs/ops/search-and-ranking.md).

Tests: `seo.prerender.test.ts`, `listingText.test.ts`, `seo.wholesale.test.ts`, `wholesaleGroups.test.ts`, `wholesaleShelf.test.ts`, `wholesaleCatalogue.test.ts`.
