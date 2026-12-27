# Google Play: what the listing says and why

App `com.venya.marketplace`. The app is a shell around https://descu.ai (see `ANDROID_BUILD_GUIDE.md`),
so everything the site collects counts as collected by the app.

## Pictures (`docs/android/store/`)

`DESCU-0-portada.png` is the feature graphic (1024×500); `1` to `5` are the phone screenshots (1080×1920),
in that order; `tablet-1` to `tablet-4` are the 10-inch tablet screenshots (1920×1080); `en/` and `zh/` hold the
same set for the English and Chinese listings. They are real screens of the site with sample goods, rendered from
CC0 models: no brands, no real people. Take new ones when the home, search, sell, price or chat screen changes visibly.

Since 26 December 2026 the default listing puts wholesale first, in its texts and its pictures: `DESCU-mayoreo-0.png`
is the feature graphic, `DESCU-mayoreo-1` to `3` are the first three phone screenshots, and the five above follow
(Google takes eight). They are screens of the live site at 390 × 764, signed out, with real goods: before taking new
ones, look that no brand, character or person is on them, and that the city in the sentence is an example. Captions:
Schibsted Grotesk 600, 86/110 px, on `#fdf2f8`.

Store settings: category Shopping (Tools until 26 December 2026), tags Business and Shopping, the sales WhatsApp as
the public phone number.

The two custom listings (people searching for used phones, people wanting to sell) use the same pictures; the
selling one starts with `3` and `4`. The tablet pictures go into both tablet fields, 7 and 10 inch.

Before saving, Google asks whether pictures were made with AI. These were (captions, layout and the rendered goods),
so all of them are labelled "created or edited using AI"; the logo is not. Google shows that label in the store.

## Data safety form

Collected, never sold and not shared (payment, hosting, AI and analytics companies work for us as service
providers, which Google does not count as sharing). Encrypted in transit. Accounts are created with Google
sign-in (OAuth). Account deletion: https://descu.ai/eliminar-cuenta. That page and /privacy-policy also carry their
text in the HTML (`scripts/readablePages.ts`), for checkers that do not run JavaScript.

| Data type | Required | Purpose |
|---|---|---|
| Name | yes | App functionality, account management |
| Email address | yes | App functionality, account management |
| User IDs | yes | App functionality, account management |
| Address, phone number (deliveries; to be told when something wanted is listed) | optional | App functionality |
| Other personal info (ID for "vendedor verificado") | optional | Fraud prevention, security and compliance |
| User payment info (the account a seller is paid to) | optional | App functionality |
| Purchase history (orders) | optional | App functionality |
| Approximate location (city from the connection) | yes | App functionality |
| Precise location (distances, meeting points) | optional | App functionality |
| Photos | optional | App functionality, fraud prevention (ID check) |
| Other in-app messages (chat) | optional | App functionality, fraud prevention |
| App interactions (Google Analytics) | yes | Analytics |
| In-app search history | optional | App functionality, analytics |
| Other user-generated content (listings, reviews) | optional | App functionality |
| Device or other IDs (analytics and payment cookies) | yes | Analytics, fraud prevention |

Not collected: card numbers (typed into Stripe), voice (the phone turns it into text; we get the text),
contacts, files, calendar, health, crash logs.

Change this table, the form and the privacy page together.

## Release notes 1.7 (14)

Wholesale is left out until there are wholesale products to see.

**es-419** DESCU se renovó por completo:
• Dile a DESCU qué buscas, hablando o escribiendo, y te muestra primero lo que más te conviene.
• Busca con una foto.
• Para vender, toma una foto: escribe el anuncio y te dice en cuánto se vende usado.
• Corregimos el problema por el que la app abría sin productos y no dejaba entrar.

**en-AU** DESCU, rebuilt:
• Tell DESCU what you're looking for, by voice or typing, and it shows the best fit first.
• Search with a photo.
• To sell, take a photo: it writes the listing and tells you what it sells for used.
• Fixed: the app opened without listings and sign-in did not work.

**zh-CN** DESCU 全新改版：
• 说一句或打几个字，就能找到你想要的，最合适的排在最前面。
• 用照片找同款。
• 卖东西只要拍张照：自动写好介绍，并告诉你二手大概卖多少。
• 修复：打开后没有商品、无法登录的问题。
