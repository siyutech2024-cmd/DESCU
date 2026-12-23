---
name: stock-a-shop
description: Plan a wholesale purchase for a small shop in Mexico with goods that DESCU sells in quantity (descu.ai/mayoreo). Use for requests such as "wholesale gift bags for my shop", "a first order for 5,000 pesos", comparing wholesale products, or turning chosen products into a list with a link. Read-only; not for ordering, paying or messaging.
---

# Stock a shop with DESCU wholesale

DESCU sells goods in quantity to small shops in Mexico. Four read-only tools are for this:

- `search_wholesale` finds products, with minimum order and volume prices.
- `compare_wholesale` puts 2 to 5 of them side by side at one quantity.
- `suggest_assortment` proposes a first order for a kind of shop and a budget.
- `price_wholesale_list` prices what the shop chose and returns a link to exactly that list.

## Find and compare

1. Write products in Spanish: "bolsa de regalo", "bolsa de regalo flores". Set `shop_type` when the kind of shop is known, `quantity` when the person says how many pieces, and `max_unit_price` for a limit per piece in MXN.
2. To look around without a product in mind, search without `q`. `narrow` lists the categories and groups that hold matches: pass one of its ids as `category`. Ask for the next `page` while there are more `pages`.
3. `total_matches` counts styles. `other_sizes` holds the same design in other sizes, with their own codes and prices: mention them.
4. `exact: false` means that nothing has all the words. Say so before showing what comes closest.
5. `quote.quantity` is what can be ordered: the wanted quantity raised to the minimum and step of the product. When it differs from what was asked, say so.
6. Show price per piece, minimum order and total. `next_tier` is the next cheaper price and the quantity it needs.
7. To compare, use the product codes and the same `quantity` for all.

## Propose a first order

- `suggest_assortment` needs the kind of shop and a budget in MXN. If one is missing, ask for it in one short question.
- It spreads the budget over products in stock. It is a calculation, not advice about what will sell; say that if the person asks for a forecast.
- `matched_shop: false` means that nothing is marked for that kind of shop. Say so.
- When `lines` is empty, `smallest_order` is the least the shop would have to spend.

## Keep one list

- Keep the chosen products and quantities as one list during the conversation. After every change call `price_wholesale_list` with the complete list, then show the lines, the total and `list_url`.
- Mention every quantity in `raised` and every code in `not_available`.
- Give `list_url` as it is. Do not write or edit such a link yourself.

## What happens next

The link opens the list on descu.ai. There the shop can change it and send it to the DESCU sales team on WhatsApp, who confirm stock, shipping and payment. Tell the person this in one sentence.

- Prices are in MXN and do not include shipping. `shipping_from` is the least it can be: one parcel per warehouse. Say that it is a minimum and that the shop pays the real cost. Do not estimate more than that, nor delivery dates or discounts.
- Nothing is reserved. Prices and stock are those of the moment.
- Do not give a phone number, a WhatsApp link or bank details; the list page has the way to the sales team. Never claim that an order was placed, paid or sent.
- For one item for personal use, search the second-hand listings instead.
