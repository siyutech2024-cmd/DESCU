# ChatGPT 接口说明（MCP）

`POST https://descu.ai/api/chatgpt/mcp`，版本 1.1.0。代码：`api/_lib/routes/agents.ts`、`api/_lib/domain/pluginCatalog.ts`、`pluginGoods.ts`。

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

## 批发三个工具：已写好，默认关闭

**评估结论：现在不能写进介绍。** 批发页面、阶梯价和配货逻辑已经上线，但批发商品是 0 件。工具已经写好并通过测试，两个条件都满足才会出现在工具列表里：

1. Vercel 环境变量 `MCP_WHOLESALE=on`
2. 有货的批发商品不少于 10 件

开关没开时，这三个名字对外等同不存在，调用返回 `-32602 Unknown tool`。完整定义见 [tools-wholesale.json](tools-wholesale.json)，代码在 `api/_lib/services/wholesaleTools.ts`。
配货与网页用的是同一段代码（`api/_lib/domain/wholesaleOrder.ts`），两边结果一致。权限与前两个工具相同：无需登录，只读；不返回底价、内部备注、销售电话。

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
  "order_url": "https://descu.ai/mayoreo?tienda=papeleria&monto=1500"
}
```

预算不够任何起订量时，`lines` 为空，`smallest_order` 给出最少要花多少。没有标注适合这类店的商品时，`matched_shop` 为 `false`。

### 启用前要先解决的问题

OpenAI 要求购买在开发者自己的域名上完成（plugin-guidelines 5.3）。现在批发是用 WhatsApp 下单、转账付款，官方文档没有说明这样是否允许。启用前二选一：

- 先在 descu.ai 上做一个订单提交页，或者
- 先向 OpenAI 确认

### 启用步骤（第一版发布之后）

1. 后台上架至少 10 件有货的批发商品，网页上确认价格和起订量正确。
2. 在 Vercel 加 `MCP_WHOLESALE=on`，重新部署。`tools/list` 应变成 5 个工具。
3. OpenAI 每天自动扫描接口，新工具通过检查后才可用。
4. 介绍、skill、案例加上批发内容，`version` 加一，用 `--wholesale` 参数打包，重新送审。隐私页同时补一句：批发搜索会用到店铺类型、数量和预算。

## 测试结果

**自动测试：** 58 组 501 项全部通过，其中插件接口 37 项、批发工具 27 项。运行 `npm test`。

**线上实测**（2026-12-22，提交 `0920f78`，从浏览器直接请求线上接口）：

| 项目 | 结果 | 用时 |
| --- | --- | --- |
| `initialize`、`tools/list` | 1.1.0；两个工具，都有输出结构 | |
| 案例 1：200 比索以内的背包 | 5 件，100 到 150 比索 | 630 ms |
| 案例 2：Dobble 商品链接 | 135 比索，Tlalnepantla，当面交付 | 624 ms |
| 案例 3：太阳能灯按价格比较 | 90、120、150、245 比索；逐件读取描述 | 501 ms，每件 268 到 612 ms |
| 案例 4：离墨西哥城中心最近的三盏灯，30 公里内 | 0、15、15 公里 | 421 ms |
| 案例 5：250 比索的背包、笔袋、马克笔 | 三次搜索；100 + 55 + 50 = 205 比索 | 337 到 413 ms |
| 10 比索以内的 Dobble | 0 件 | 601 ms |
| 耳机、自行车、鼠标、锅具、英文 backpack | 4、5、4、5、5 件 | 524 到 807 ms |
| 不允许展示的商品（刀具、成人用品）：按词搜索，按编号打开 | 0 件；提示不可用 | 343 到 372 ms |
| 搜索词里写电话、不支持的参数、只给半径不给城市 | 都拒绝，并说明原因 | 154 到 224 ms |
| 不存在的工具 `buy`，未开启的 `search_wholesale` | `-32602 Unknown tool` | |
| `GET`、`DELETE`、批量消息、通知 | 405、405、400、202 | |
| 从其他网站（example.com）跨域连接 | 成功 | |
| 逐件打开全部 830 件 | 516 件展示，314 件不展示，0 次失败 | |

**批发工具**只在本地用 12 件虚构商品测试：报价数量、阶梯价、比较、配货与网页一致、预算不足、缺货不出现、内部字段不泄露，都通过。线上没有批发商品，所以没有线上测试。

自己再测一遍：

```bash
curl -s https://descu.ai/api/chatgpt/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_listings","arguments":{"q":"mochila","max_price":200}}}'
```
