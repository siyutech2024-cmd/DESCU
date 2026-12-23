# ChatGPT 接口说明（MCP）

`POST https://descu.ai/api/chatgpt/mcp`，版本 1.2.0，六个工具，2026-12-23 全部在线。
代码：`api/_lib/routes/agents.ts`、`api/_lib/domain/pluginCatalog.ts`、`pluginGoods.ts`、`api/_lib/services/wholesaleTools.ts`。

## 连接方式和权限

| | |
| --- | --- |
| 协议 | MCP streamable HTTP，无状态，一次一条 JSON-RPC 消息，返回 `application/json` |
| 协议版本 | 2025-11-25、2025-06-18、2025-03-26、2024-11-05；请求别的版本时回答 2025-06-18 |
| 登录 | 不需要。没有账号、密钥、OAuth。`.mcp.json` 里写的是 `"type": "none"` |
| 能做什么 | 只读在售商品。不写数据库，不发消息，不下单，不付款 |
| 跨域 | 允许任何来源 |
| 其他请求 | `GET`、`DELETE` 返回 405；通知返回 202；批量消息返回 400 |
| 工具声明 | `readOnlyHint: true`、`destructiveHint: false`、`openWorldHint: false`、`idempotentHint: true` |
| 日志 | 出错时只记工具名和错误原因，不记用户搜了什么 |

每个工具都有严格的输入和输出结构，完整定义见 [tools-live.json](tools-live.json)（二手）和 [tools-wholesale.json](tools-wholesale.json)（批发）。结果同时放在 `structuredContent` 和一段同内容的文本里。参数不对或商品不可用时返回 `isError: true` 和一句英文说明；工具不存在返回 `-32602`。

下面的示例都是线上真实数据。

## 二手商品

### `search_listings` 搜索

| 参数 | 说明 |
| --- | --- |
| `q` 必填 | 商品词，2 到 80 字，西班牙语效果最好 |
| `also_called` | 同一商品的其他叫法，最多 5 个 |
| `min_price`、`max_price` | 比索 |
| `delivery` | `shipping` 邮寄，`meetup` 当面 |
| `near_city`、`radius_km` | Ciudad de México、Tlalnepantla、Monterrey、Guadalajara；半径 1 到 500 公里，必须和城市一起用 |
| `sort` | `relevance`、`price_asc`、`price_desc`、`nearest`（需要城市）、`newest`。名称就是该商品的排在前面，只是提到它的排在后面 |
| `page`、`limit` | 第几页，1 到 10；每页 1 到 10 件，默认 5 |

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "search_listings",
    "arguments": { "q": "mochila", "also_called": ["backpack", "morral"], "max_price": 200, "limit": 2 }
  }
}
```

返回的 `structuredContent`：

```json
{
  "results": [
    {
      "id": "ba3f7d34-4af5-45ed-a0e1-8828bcd9f0bb",
      "url": "https://descu.ai/product/ba3f7d34-4af5-45ed-a0e1-8828bcd9f0bb",
      "title": "Mochila Roja - ¡Nuevo!",
      "price": 100,
      "currency": "MXN",
      "category": "Clothing",
      "city": "Tlalnepantla",
      "delivery": "meetup",
      "condition": "new"
    },
    {
      "id": "6b56804a-1696-431d-88b1-664bd675026c",
      "url": "https://descu.ai/product/6b56804a-1696-431d-88b1-664bd675026c",
      "title": "Mochila Lila Nueva",
      "price": 150,
      "currency": "MXN",
      "category": "Clothing",
      "city": "Tlalnepantla",
      "delivery": "meetup",
      "condition": "new"
    }
  ],
  "page": 1,
  "has_more": true,
  "near_city": null,
  "search_url": "https://descu.ai/buscar?q=mochila&max=200"
}
```

- 带 `near_city` 时，每件商品多一个 `approx_distance_km`，取整到公里。
- `condition` 是卖家说的成色：填了就用填的，没填就看介绍里有没有写全新或二手；都没有就是 `null`。
- `has_more: true` 表示下一页还有。`partial: true` 只在结果极多、没有读完时出现。
- `search_url` 是网站上的同款搜索，能看到全部商品。

### `get_listing` 查一件商品

编号来自 `descu.ai/product/{id}` 链接或搜索结果。

```json
{ "name": "get_listing", "arguments": { "id": "1134fd06-6138-4c03-8bdf-de62726269b8" } }
```

```json
{
  "id": "1134fd06-6138-4c03-8bdf-de62726269b8",
  "url": "https://descu.ai/product/1134fd06-6138-4c03-8bdf-de62726269b8",
  "title": "Juego de Cartas Dobble Sellado",
  "price": 135,
  "currency": "MXN",
  "category": "Other",
  "city": "Tlalnepantla",
  "delivery": "meetup",
  "condition": "new",
  "description": "Juego de cartas Dobble nuevo y sellado. Divertido para todas las edades. De ritmo rápido y atractivo."
}
```

`description` 是卖家原话，最多 600 字，带联系方式的句子会去掉。已售、下架或不在展示范围内：

```json
{ "isError": true, "content": [{ "type": "text", "text": "Listing unavailable in this catalog." }] }
```

### 哪些二手商品会出现

规则在 `api/_lib/domain/pluginGoods.ts`，搜索和按编号查询用同一套：

- 在售、未删除、在墨西哥、以比索标价、不是付费推广
- 名称里认得出是什么实物：箱包、灯具、厨房用品、文具、玩具、家居、家具、电子产品、美妆、母婴、运动、宠物、工具、车用配件、服饰、乐器、图书
- 不含 OpenAI 禁止的内容：成人用品、刀具武器、药品、烟酒、赌博、偷拍设备、数字商品和账号、服务和租赁、仿品字样。医疗器械、美白祛疤和减肥类也不展示
- 名称里带最常被仿冒的品牌不展示，因为无法判断真假；写着金、银、钻石的首饰同理
- 名称带电话等联系方式的不展示；描述里带的，只去掉那几句

2026-12-23 用线上接口逐件核对：830 件在售商品中展示 738 件，返回的描述里没有发现联系方式。

## 批发商品

后台有“展示中”的批发商品时，`tools/list` 自动带上这四个工具；一件都没有时，接口里看不到它们。环境变量 `MCP_WHOLESALE=off` 可以在不动商品和网页的情况下收起它们。

报价、配货、运费和网页用的是同一段代码（`api/_lib/domain/wholesaleOrder.ts`），搜索和分类也和网页一样（`wholesaleShelf.ts`），两边结果一致。权限与二手工具相同：无需登录，只读；不返回底价、内部备注、仓库、销售电话。

**清单链接。** `https://descu.ai/mayoreo?tienda=papeleria&lista=M-0443.60_M-0445.24`：商品编号.件数，用 `_` 连接，最多 40 种。整份清单就写在链接里，不存数据库，也不需要账号。客户打开后可以修改，再用 WhatsApp 发给销售。

**运费。** `shipping_from` 是最低运费：每个仓库至少一个包裹，每个 300 比索，最重 25 公斤、40 × 40 × 60 cm。客户按实际运费付，付款前由销售确认。

### `search_wholesale` 批发商品搜索

| 参数 | 说明 |
| --- | --- |
| `q` | 商品词或商品编号，可以不填，直接看目录 |
| `category` | 分类或小类的编号，取自上一次结果的 `narrow` |
| `shop_type` | 哪种店要卖 |
| `quantity` | 每款要几件；报价按这个数量，自动进到能订的数量 |
| `max_unit_price` | 每件最高价 |
| `sort` | `best_match`、`cheapest` |
| `page`、`limit` | 第几页，1 到 1000；每页 1 到 10 款，默认 5 |

```json
{ "name": "search_wholesale", "arguments": { "q": "bolsa de regalo flores", "quantity": 100, "limit": 1 } }
```

```json
{
  "currency": "MXN",
  "requested_quantity": 100,
  "total_matches": 32,
  "exact": true,
  "page": 1,
  "pages": 32,
  "results": [
    {
      "code": "M-0446",
      "title": "Bolsa de regalo chica · Flores de peonía · 18 × 23 × 10 cm",
      "description": "Paquete de 12 bolsas con asa. Cada una mide 18 cm de ancho, 23 de alto y 10 de fondo. En la foto hay 4 diseños; te confirmamos cuáles tenemos antes de que pagues.",
      "category": "bolsas-de-regalo",
      "category_name": "Gift bags and wrapping > Gift bags",
      "shop_types": ["papeleria", "regalos", "mercado"],
      "url": "https://descu.ai/mayoreo/M-0446",
      "in_stock": true,
      "min_quantity": 12,
      "quantity_step": 12,
      "price_tiers": [{ "min_quantity": 12, "unit_price": 9 }],
      "box_units": 480,
      "box_weight_kg": null,
      "quote": { "quantity": 108, "unit_price": 9, "total": 972, "next_tier": null },
      "other_sizes": [
        { "code": "M-0445", "size": "26 × 32 × 10 cm", "min_quantity": 12, "unit_price": 12 },
        { "code": "M-0444", "size": "30 × 39 × 12 cm", "min_quantity": 12, "unit_price": 15 }
      ]
    }
  ],
  "narrow": []
}
```

- `total_matches` 数的是设计，同款不同尺寸算一个；其他尺寸在 `other_sizes` 里。
- `exact: false` 表示没有一款包含全部的词，给出的是最接近的。
- `narrow` 列出有结果的分类或小类，拿编号当 `category` 再搜一次就只看那一类。现在只有礼品袋一类，所以是空的。

### `compare_wholesale` 批发商品比较

参数：`codes` 2 到 5 个商品编号，`quantity` 可选。不填数量时按各自的起订量报价。

```json
{ "name": "compare_wholesale", "arguments": { "codes": ["M-0443", "M-0441"], "quantity": 100 } }
```

```json
{
  "currency": "MXN",
  "requested_quantity": 100,
  "products": [
    { "code": "M-0443", "title": "Bolsa de regalo chica · Cumpleaños con confeti · 18 × 23 × 10 cm", "…": "其余字段同上", "quote": { "quantity": 108, "unit_price": 9, "total": 972, "next_tier": null } },
    { "code": "M-0441", "title": "Bolsa de regalo grande · Cumpleaños con confeti · 30 × 39 × 12 cm", "…": "其余字段同上", "quote": { "quantity": 108, "unit_price": 15, "total": 1620, "next_tier": null } }
  ],
  "lowest_unit_price": "M-0443",
  "lowest_total": "M-0443",
  "not_found": []
}
```

### `suggest_assortment` 按预算建议混批组合

参数：`shop_type` 必填，`budget_mxn` 必填，100 到 10,000,000，不含运费。店铺类型：abarrotes、papeleria、regalos、fiestas、jugueteria、belleza、ropa、hogar、celulares、mascotas、ferreteria、mercado。最多 12 种商品，数量都符合起订量和加购单位。

```json
{ "name": "suggest_assortment", "arguments": { "shop_type": "papeleria", "budget_mxn": 1500 } }
```

```json
{
  "currency": "MXN",
  "shop_type": "papeleria",
  "matched_shop": true,
  "budget": 1500,
  "lines": [
    { "code": "M-0085", "title": "Bolsa de regalo chica · Cumpleaños, letras de colores · 18 × 23 × 10 cm", "url": "https://descu.ai/mayoreo/M-0085", "quantity": 12, "unit_price": 8, "line_total": 96 },
    { "code": "M-0242", "title": "Bolsa de regalo mediana · Baby shower, niño y niña · 26 × 32 × 10 cm", "url": "https://descu.ai/mayoreo/M-0242", "quantity": 12, "unit_price": 11, "line_total": 132 },
    "……一共 12 种"
  ],
  "total": 1500,
  "remaining": 0,
  "shipping_included": false,
  "shipping_from": 300,
  "parcels_at_least": 1,
  "smallest_order": null,
  "list_url": "https://descu.ai/mayoreo?tienda=papeleria&lista=M-0085.12_M-0242.12_M-0334.12_M-0428.12_M-0014.12_M-0452.12_M-0384.12_M-0359.12_M-0185.12_M-0028.12_M-0231.12_M-0007.12"
}
```

预算不够任何起订量时，`lines` 为空，`list_url` 为 `null`，`smallest_order` 给出最少要花多少。没有标注适合这类店的商品时，`matched_shop` 为 `false`。

### `price_wholesale_list` 给选好的清单报价并生成链接

客户挑选、增减商品时用，每次都传完整清单。参数：`items` 1 到 40 项，每项 `code` 和 `quantity`；`shop_type` 可选。

```json
{ "name": "price_wholesale_list", "arguments": { "shop_type": "papeleria", "items": [
  { "code": "M-0443", "quantity": 50 }, { "code": "M-0445", "quantity": 24 }, { "code": "M-9999", "quantity": 12 }
] } }
```

```json
{
  "currency": "MXN",
  "lines": [
    { "code": "M-0443", "title": "Bolsa de regalo chica · Cumpleaños con confeti · 18 × 23 × 10 cm", "url": "https://descu.ai/mayoreo/M-0443", "quantity": 60, "unit_price": 9, "line_total": 540 },
    { "code": "M-0445", "title": "Bolsa de regalo mediana · Flores de peonía · 26 × 32 × 10 cm", "url": "https://descu.ai/mayoreo/M-0445", "quantity": 24, "unit_price": 12, "line_total": 288 }
  ],
  "total": 828,
  "raised": [{ "code": "M-0443", "asked": 50, "quantity": 60 }],
  "not_available": ["M-9999"],
  "shipping_included": false,
  "shipping_from": 300,
  "parcels_at_least": 1,
  "list_url": "https://descu.ai/mayoreo?tienda=papeleria&lista=M-0443.60_M-0445.24"
}
```

`raised` 是被调到可订数量的商品，`not_available` 是编号不存在或缺货的商品。没有一件能订时返回 `isError: true`。

## 测试结果

**自动测试：** 运行 `npm test`。插件接口在 `pluginCatalog.test.ts`，批发工具在 `wholesaleTools.test.ts`，搜索和分类在 `wholesaleShelf.test.ts`，清单链接的预览在 `seo.prerender.test.ts`。

**线上实测**（2026-12-23，提交 `ca4ae00`，从浏览器直接请求线上接口）：

| 项目 | 结果 | 用时 |
| --- | --- | --- |
| `tools/list` | 六个工具，都有输入输出结构 | |
| 案例 1：200 比索以内的背包 | 5 件，100 到 150 比索；第二页还有 5 件 | 594 ms |
| 案例 2：太阳能灯按价格比较 | 90、120、150、245 比索；逐件读取描述 | 627 ms，每件 247 到 273 ms |
| 案例 3：文具店 5,000 比索首批进货，第一款加倍 | 12 种 468 件，4,980 比索；加倍后 5,460 比索，链接打开是同一份 | 183、146 ms |
| 案例 4：礼品店、每件 10 比索以内的礼品袋 | 107 个设计，前五款 9 到 10 比索 | 约 160 ms |
| 案例 5：小号和大号各 100 件 | 都按 108 件报价：972 和 1,620 比索 | 约 160 ms，首次 898 ms |
| 批发目录翻到最后一页 | 223 个设计，每页 10 款共 23 页；第 24 页为空 | 146 到 165 ms |
| 不存在的分类、只有失效编号的清单、搜索词里写邮箱 | 都拒绝，并说明原因 | 137 到 206 ms |
| 搜成人用品、猎刀、偷拍摄像头、电子烟 | 都是 0 件 | |
| 逐件打开全部 830 件二手商品 | 738 件展示，92 件不展示，0 次失败 | |

协议部分（`-32602 Unknown tool`、405、400、202、跨域）由自动测试覆盖，12 月 22 日也在线上测过。

自己再测一遍：

```bash
curl -s https://descu.ai/api/chatgpt/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_wholesale","arguments":{"q":"bolsa de regalo","quantity":100}}}'
```
