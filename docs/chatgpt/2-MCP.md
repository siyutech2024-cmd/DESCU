# ChatGPT 接口说明（MCP）

`POST https://descu.ai/api/chatgpt/mcp`，版本 1.2.0。代码：`api/_lib/routes/agents.ts`、`api/_lib/domain/pluginCatalog.ts`、`pluginGoods.ts`、`api/_lib/services/wholesaleTools.ts`。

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

每个工具都有严格的输入和输出结构，完整定义见 [tools-live.json](tools-live.json)。结果同时放在 `structuredContent` 和一段同内容的文本里。参数不对或商品不可用时返回 `isError: true` 和一句英文说明；工具不存在返回 `-32602`。

## 已上线：`search_listings`

按商品搜索，可用于查找、比较和挑选。

| 参数 | 说明 |
| --- | --- |
| `q` 必填 | 商品词，2 到 80 字，西班牙语效果最好 |
| `also_called` | 同一商品的其他叫法，最多 5 个（**1.1.0 新增**） |
| `min_price`、`max_price` | 比索 |
| `delivery` | `shipping` 邮寄，`meetup` 当面 |
| `near_city`、`radius_km` | Ciudad de México、Tlalnepantla、Monterrey、Guadalajara；半径 1 到 500 公里，必须和城市一起用 |
| `sort` | `relevance`、`price_asc`、`price_desc`、`nearest`（需要城市）、`newest`。名称就是该商品的排在前面，只是提到它的排在后面 |
| `limit` | 1 到 10，默认 5 |

请求（12 月 22 日线上实测）：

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
      "condition": null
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
      "condition": null
    }
  ],
  "near_city": null,
  "search_url": "https://descu.ai/buscar?q=mochila&max=200"
}
```

- 带 `near_city` 时，每件商品多一个 `approx_distance_km`，取整到公里。
- `condition` 为 `null` 表示卖家没有填写成色。
- `partial: true` 只在结果极多、没有读完时出现。
- `search_url` 是网站上的同款搜索，能看到全部商品（**1.1.0 新增**）。

## 已上线：`get_listing`

用公开商品编号查一件商品。编号来自 `descu.ai/product/{id}` 链接或搜索结果。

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
  "condition": null,
  "description": "Juego de cartas Dobble nuevo y sellado. Divertido para todas las edades. De ritmo rápido y atractivo."
}
```

`description` 是卖家原话，最多 600 字，带联系方式的句子会去掉（**1.1.0 新增**）。已售、下架或不在展示范围内：

```json
{ "isError": true, "content": [{ "type": "text", "text": "Listing unavailable in this catalog." }] }
```

## 哪些商品会出现

规则在 `api/_lib/domain/pluginGoods.ts`，搜索和按编号查询用同一套：

- 在售、未删除、在墨西哥、以比索标价、不是付费推广
- 名称属于日常实物：箱包、灯具、厨房用品、文具、玩具、家居、家具、电子配件、运动、宠物、工具、服饰、乐器、图书
- 不含 OpenAI 禁止的内容：成人用品、刀具武器、药品和医疗器械、烟酒、赌博、数字商品和账号、服务和租赁、仿品字样
- 名称里带最常被仿冒的品牌也不展示，因为无法判断真假
- 名称带电话等联系方式的不展示；描述里带的，只去掉那几句

2026-12-22 用线上接口逐件核对：830 件在售商品中展示 516 件，返回的描述里没有发现联系方式。

## 批发四个工具：有商品就出现

后台 `/admin/mayoreo` 有“展示中”的批发商品时，`tools/list` 会自动多出这四个；一件都没有时，接口里看不到它们。**2026-12-22 批发商品是 0 件，所以线上现在是两个工具。**
环境变量 `MCP_WHOLESALE=off` 可以在不动商品和网页的情况下收起它们。

完整定义见 [tools-wholesale.json](tools-wholesale.json)，代码在 `api/_lib/services/wholesaleTools.ts`。
报价和配货与网页用的是同一段代码（`api/_lib/domain/wholesaleOrder.ts`），两边结果一致。权限与前两个工具相同：无需登录，只读；不返回底价、内部备注、销售电话。

**清单链接。** `https://descu.ai/mayoreo?tienda=papeleria&lista=M-0003.40_M-0007.36`：商品编号.件数，用 `_` 连接，最多 40 种。整份清单就写在链接里，不存数据库，也不需要账号。客户打开后可以修改，再用 WhatsApp 发给销售，消息里带明细、总价和同一个链接。

下面的示例来自本地测试服务器，**商品是虚构的**。

### `search_wholesale` 批发商品搜索

参数：`q`、`category`、`shop_type`、`quantity`、`max_unit_price`、`limit`（1 到 10，默认 5），都可以不填。要的数量会自动进到该商品允许的数量。

```json
{ "name": "search_wholesale", "arguments": {"q": "cable usb", "quantity": 90, "limit": 1} }
```

```json
{
  "currency": "MXN",
  "requested_quantity": 90,
  "total_matches": 2,
  "results": [
    {
      "code": "M-0003",
      "title": "Cable USB tipo C de 1 m",
      "description": "Empaque individual, listo para colgar.",
      "category": "celulares",
      "shop_types": ["celulares", "papeleria", "abarrotes"],
      "url": "https://descu.ai/mayoreo?producto=M-0003",
      "in_stock": true,
      "min_quantity": 20,
      "quantity_step": 20,
      "price_tiers": [{ "min_quantity": 20, "unit_price": 14 }, { "min_quantity": 100, "unit_price": 11 }],
      "box_units": 200,
      "box_weight_kg": 6,
      "quote": { "quantity": 100, "unit_price": 11, "total": 1100, "next_tier": null }
    }
  ]
}
```

### `compare_wholesale` 批发商品比较

参数：`codes` 2 到 5 个商品编号，`quantity` 可选。不填数量时按各自的起订量报价。

```json
{ "name": "compare_wholesale", "arguments": {"codes": ["M-0003", "M-0004"], "quantity": 40} }
```

```json
{
  "currency": "MXN",
  "requested_quantity": 40,
  "products": [
    {
      "code": "M-0003",
      "title": "Cable USB tipo C de 1 m",
      "description": "Empaque individual, listo para colgar.",
      "category": "celulares",
      "shop_types": ["celulares", "papeleria", "abarrotes"],
      "url": "https://descu.ai/mayoreo?producto=M-0003",
      "in_stock": true,
      "min_quantity": 20,
      "quantity_step": 20,
      "price_tiers": [{ "min_quantity": 20, "unit_price": 14 }, { "min_quantity": 100, "unit_price": 11 }],
      "box_units": 200,
      "box_weight_kg": 6,
      "quote": { "quantity": 40, "unit_price": 14, "total": 560, "next_tier": { "min_quantity": 100, "unit_price": 11 } }
    },
    {
      "code": "M-0004",
      "title": "Cable USB tipo C de 2 m",
      "description": "Empaque individual, listo para colgar.",
      "category": "celulares",
      "shop_types": ["celulares", "papeleria"],
      "url": "https://descu.ai/mayoreo?producto=M-0004",
      "in_stock": true,
      "min_quantity": 20,
      "quantity_step": 20,
      "price_tiers": [{ "min_quantity": 20, "unit_price": 19 }, { "min_quantity": 100, "unit_price": 15.5 }],
      "box_units": 150,
      "box_weight_kg": 8,
      "quote": { "quantity": 40, "unit_price": 19, "total": 760, "next_tier": { "min_quantity": 100, "unit_price": 15.5 } }
    }
  ],
  "lowest_unit_price": "M-0003",
  "lowest_total": "M-0003",
  "not_found": []
}
```

### `suggest_assortment` 按预算建议混批组合

参数：`shop_type` 必填（abarrotes、papeleria、celulares、belleza、regalos、ferreteria、ropa、mercado），`budget_mxn` 必填，100 到 10,000,000，不含运费。最多 8 种商品，数量都符合起订量和加购单位。

```json
{ "name": "suggest_assortment", "arguments": {"shop_type": "papeleria", "budget_mxn": 1500} }
```

```json
{
  "currency": "MXN",
  "shop_type": "papeleria",
  "matched_shop": true,
  "budget": 1500,
  "lines": [
    { "code": "M-0003", "title": "Cable USB tipo C de 1 m", "url": "https://descu.ai/mayoreo?producto=M-0003", "quantity": 20, "unit_price": 14, "line_total": 280 },
    { "code": "M-0007", "title": "Estuche para lápices", "url": "https://descu.ai/mayoreo?producto=M-0007", "quantity": 12, "unit_price": 24, "line_total": 288 },
    { "code": "M-0009", "title": "Rompecabezas de 100 piezas", "url": "https://descu.ai/mayoreo?producto=M-0009", "quantity": 12, "unit_price": 33, "line_total": 396 },
    { "code": "M-0012", "title": "Bolsa de regalo mediana", "url": "https://descu.ai/mayoreo?producto=M-0012", "quantity": 50, "unit_price": 6, "line_total": 300 }
  ],
  "total": 1264,
  "remaining": 236,
  "shipping_included": false,
  "smallest_order": null,
  "list_url": "https://descu.ai/mayoreo?tienda=papeleria&lista=M-0003.20_M-0007.12_M-0009.12_M-0012.50"
}
```

预算不够任何起订量时，`lines` 为空，`list_url` 为 `null`，`smallest_order` 给出最少要花多少。没有标注适合这类店的商品时，`matched_shop` 为 `false`。

### `price_wholesale_list` 给选好的清单报价并生成链接

客户挑选、增减商品时用，每次都传完整清单。参数：`items` 1 到 40 项，每项 `code` 和 `quantity`；`shop_type` 可选。

```json
{ "name": "price_wholesale_list", "arguments": {"shop_type": "papeleria", "items": [
  {"code": "M-0003", "quantity": 40}, {"code": "M-0007", "quantity": 30}, {"code": "M-0006", "quantity": 10}
]} }
```

```json
{
  "currency": "MXN",
  "lines": [
    { "code": "M-0003", "title": "Cable USB tipo C de 1 m", "url": "https://descu.ai/mayoreo?producto=M-0003", "quantity": 40, "unit_price": 14, "line_total": 560 },
    { "code": "M-0007", "title": "Estuche para lápices", "url": "https://descu.ai/mayoreo?producto=M-0007", "quantity": 36, "unit_price": 24, "line_total": 864 }
  ],
  "total": 1424,
  "raised": [{ "code": "M-0007", "asked": 30, "quantity": 36 }],
  "not_available": ["M-0006"],
  "shipping_included": false,
  "list_url": "https://descu.ai/mayoreo?tienda=papeleria&lista=M-0003.40_M-0007.36"
}
```

`raised` 是被调到可订数量的商品，`not_available` 是编号不存在或缺货的商品。没有一件能订时返回 `isError: true`。

## 测试结果

**自动测试：** 运行 `npm test`。插件接口在 `pluginCatalog.test.ts`，批发工具在 `wholesaleTools.test.ts`，清单链接的预览在 `seo.prerender.test.ts`。

**二手部分线上实测**（2026-12-22，提交 `0920f78`，从浏览器直接请求线上接口；1.2.0 没有改动这两个工具）：

| 项目 | 结果 | 用时 |
| --- | --- | --- |
| `initialize`、`tools/list` | 两个工具，都有输出结构 | |
| 案例 1：200 比索以内的背包 | 5 件，100 到 150 比索 | 630 ms |
| 用商品链接查 Dobble 卡牌 | 135 比索，Tlalnepantla，当面交付 | 624 ms |
| 案例 2：太阳能灯按价格比较 | 90、120、150、245 比索；逐件读取描述 | 501 ms，每件 268 到 612 ms |
| 离墨西哥城中心最近的三盏灯，30 公里内 | 0、15、15 公里 | 421 ms |
| 250 比索的背包、笔袋、马克笔 | 三次搜索；100 + 55 + 50 = 205 比索 | 337 到 413 ms |
| 10 比索以内的 Dobble | 0 件 | 601 ms |
| 耳机、自行车、鼠标、锅具、英文 backpack | 4、5、4、5、5 件 | 524 到 807 ms |
| 不允许展示的商品（刀具、成人用品）：按词搜索，按编号打开 | 0 件；提示不可用 | 343 到 372 ms |
| 搜索词里写电话、不支持的参数、只给半径不给城市 | 都拒绝，并说明原因 | 154 到 224 ms |
| 不存在的工具 `buy` | `-32602 Unknown tool` | |
| `GET`、`DELETE`、批量消息、通知 | 405、405、400、202 | |
| 从其他网站（example.com）跨域连接 | 成功 | |
| 逐件打开全部 830 件 | 516 件展示，314 件不展示，0 次失败 | |

**批发部分**只在本地用 12 件虚构商品测试，都通过：报价数量、阶梯价、比较、配货与网页一致、清单链接在另一台手机打开是同一份、改数量后链接跟着变、缺货和写错的编号会说明、预算不足、内部字段不泄露。线上还没有批发商品，**上架以后要用 `package-descu-plugin.py --check` 在线上再跑一遍**。

自己再测一遍：

```bash
curl -s https://descu.ai/api/chatgpt/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_listings","arguments":{"q":"mochila","max_price":200}}}'
```
