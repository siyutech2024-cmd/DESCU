# Wholesale search, numbers and the order of the goods

## Search

`GET /api/mayoreo/shelf?q=…` → `lookAt()` in `services/wholesaleCatalogue.ts`:

1. `domain/wholesaleQuery.ts` reads the words: codes, a highest price, "cheap", chatter to leave out, the thing itself (the head) and what it should be like (the wishes). Everything it knows stands in `domain/wholesaleThings.ts`: things with their Spanish and English names, the signs of the supplier's Chinese name, their groups and what only looks like them; traits; days and occasions; kinds of shops.
2. Words that are in no book and in no product name are put right (`wholesale_spell`, then the nearest word of the book). The answer says so in `right`.
3. `wholesale_search()` in the database scores every candidate: name begins with the thing > contains it > is made for it > only shows it; the Chinese name confirms or contradicts; wishes, the words as typed, `rank_score` and what others chose after the same words (`wholesale_rank_q`) are added. Things of the same name from the same warehouse take turns. `exact` counts what has everything; with 24 of them the rest is left out.
4. Nothing found, or a riddle (a need such as "algo para vender…", a word nobody here knows) without a product that is all of it: the assistant reads the sentence once, and `search_meanings` keeps what it said. With something to show nobody waits longer than 2.5 s for it. When every word is known, the nearest goods are shown at once and the assistant is not asked.

The first screen of what is chosen from thousands of goods (a day, an occasion, a kind of shop, several things at once) stands ready in `search_meanings` with `side = 'ready'`: it is given at once and worked out again behind it after 45 minutes. `/api/cron/rank` does that every hour for the occasions of the book, and a change in the admin panel throws all of them away.

What a thing is usually not (`!mascota` of a comb) counts only while nobody says it: "peine para perro" lifts it. A pet that is said is also found by the groups of the pet shop, because names seldom say for which one, unless the name says another animal. While nobody says a pet, what is for them comes after the rest (`people`).

An occasion in `OCCASIONS`: `who` when its own words only say who it is for (then what sells for it goes first, and of that what says so), `like` for the same with other words (a wallet for men on Father's Day), `not` for names that are for somebody else (without it: what is for pets).

PostgreSQL keeps only 32 compiled patterns; a search with more takes ten times as long (a test watches the occasions). Until the migration has run the older `wholesale_find` answers.

To add a word: a line in `THINGS`, or another name in one that is there. `wholesaleQuery.test.ts` checks groups and patterns.

## Numbers

`src/lib/events.ts` → `POST /api/e` → `site_events` (180 days) → every hour `/api/cron/rank` → `item_days`, `search_days` (kept) → `events_report()` → 后台 数据分析.

- `seen`: half a card in sight for more than half a second, once per page. `click`, `view`, `dwell`, `add`, `qty`, `remove`, `lead` (list sent by WhatsApp), `search` (once somebody stays with it), `filter`, `tap` (buttons and links outside private pages), `page`, `leave` (seconds, depth), `voice`, `share`, `favorite`, `chat`, `offer`, `checkout`, `order`.
- What happens to a product later carries the search and place it was found in.
- No name, account, email, phone or IP address. Browsers that opened the back office are not counted (`dontCount`), nor machines.

## Order of the goods

`rank_goods()`: outcome (click 1, on the list 5, sent 15, paid 40; each visitor once a day per product, newer days count more) against how often it was in sight, compared with its group, smoothed. −0.6 to 1 in `rank_score`; 0 is as expected or unknown. Every day a few products of every group nobody has seen yet get 0.3, so that they have a chance. Categories open with the best score, then the newest. Second-hand opens with `products_recommended()`: new, near, complete, well received, sellers taking turns; the person can still choose newest, nearest or price.
