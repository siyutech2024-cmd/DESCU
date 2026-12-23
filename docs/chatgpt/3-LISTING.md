# 上架资料

这里的文字和 `plugins/descu/.codex-plugin/plugin.json` 完全一致，上传 ZIP 后会自动带入。要改请改 `plugin.json`。

## 页面字段

| 字段 | 内容 |
| --- | --- |
| 名称 | DESCU |
| 一句话介绍 | Find goods for sale in Mexico |
| 类目 | Other（官方清单里没有购物类目） |
| 主题色 | #DB2777 |
| Logo | 原有 DESCU Logo，512 × 512 |
| 网站 | https://descu.ai/ |
| 客服 | https://descu.ai/plugin/support.html |
| 隐私政策 | https://descu.ai/plugin/privacy.html |
| 服务条款 | https://descu.ai/plugin/terms.html |
| 联系邮箱 | siyutech2024@gmail.com |
| 开场提示 | Find backpacks for up to 200 MXN on DESCU.；Compare the solar lamps for sale on DESCU.；Suggest a backpack and a pencil case on DESCU for 200 MXN. |
| 涉及买卖 | 是 |
| 国家 | 不限制（`"countries": []`）。只想给墨西哥用户看就改成 `["MX"]` |

## 英文介绍

> DESCU is a marketplace where people in Mexico sell second-hand and new goods. Ask for a product in everyday words and see matching listings with the price in Mexican pesos, the city, how the item is delivered and a link to its page.
>
> What you can do
> • Look for bags, lights, kitchenware, stationery, toys, home goods, furniture, electronics accessories, sports gear, pet supplies and clothing
> • Set a budget in MXN, choose parcel delivery or hand-over in person, and sort by price, date or distance
> • Estimate the distance from the center of Mexico City, Tlalnepantla, Guadalajara or Monterrey
> • Compare several listings, including what each seller says about the item
> • Paste a descu.ai product link to check its current price and availability
>
> Good to know
> Most items are around Mexico City. Spanish product words work best. The plugin shows a selection of DESCU: some categories are left out. You do not need an account. The plugin only reads public listings; asking the seller, ordering and paying happen on descu.ai.

## 墨西哥西班牙语介绍

副标题：Encuentra cosas en México

> DESCU es un mercado donde la gente en México vende cosas de segunda mano y nuevas. Pide un producto con tus palabras y verás anuncios con precio en pesos mexicanos, ciudad, forma de entrega y un enlace a su página.
>
> Qué puedes hacer
> • Buscar bolsas y mochilas, lámparas, artículos de cocina, papelería, juguetes, cosas para la casa, muebles, accesorios electrónicos, deportes, mascotas y ropa
> • Poner un presupuesto en MXN, elegir envío o entrega en persona y ordenar por precio, fecha o distancia
> • Calcular la distancia aproximada desde el centro de Ciudad de México, Tlalnepantla, Guadalajara o Monterrey
> • Comparar varios anuncios, con lo que dice cada vendedor
> • Pegar un enlace de descu.ai para ver su precio y si sigue disponible
>
> Bueno saberlo
> La mayoría de los artículos está en la zona de Ciudad de México. El complemento muestra una selección de DESCU: algunas categorías no aparecen. No necesitas cuenta. Solo consulta anuncios públicos; preguntar al vendedor, pedir y pagar se hace en descu.ai.

## 中文介绍

副标题：查找墨西哥在售的二手好物

> DESCU 是墨西哥的二手与闲置商品交易平台。用平常的话说出想买的东西，就能看到在售商品的比索价格、所在城市、交付方式和商品页链接。
>
> 可以做什么
> • 查找箱包、灯具、厨房用品、文具、玩具、家居、家具、电子配件、运动、宠物用品和服饰
> • 设定比索预算，选择邮寄或当面交付，按价格、时间或距离排序
> • 估算距墨西哥城、特拉尔内潘特拉、瓜达拉哈拉或蒙特雷市中心的距离
> • 比较多件商品，包括卖家的描述
> • 粘贴 descu.ai 商品链接，查看当前价格和是否还在售
>
> 说明
> 多数商品在墨西哥城一带。插件展示的是 DESCU 的部分商品，有些类目不包含在内。无需账号。插件只读取公开商品；联系卖家、下单和付款都在 descu.ai 完成。

## 买卖说明和版本说明

> The plugin helps people find and compare physical goods that are for sale in Mexico. It is read-only: it does not take orders, reserve items or process payments. Links open the product page on descu.ai, where the purchase is completed. Paid promotions, digital goods, services and prohibited categories are left out.

> Search and compare goods for sale in Mexico, read what the seller says, check a DESCU link and get a selection within a budget. Read-only.

## 5 个正向案例

**1. Search by product and budget**

- 提问：`Find backpacks for up to 200 MXN on DESCU.`
- 工具：`search_listings`
- 预期：Searches "mochila" with a maximum price of 200 MXN. Lists up to five backpacks, each with title, price in MXN, city, delivery and a descu.ai link. No price is above 200 MXN.
- 12 月 22 日线上结果：线上现有 5 件以上，100 到 150 比索

**2. Check a public product link**

- 提问：`What is the current price of https://descu.ai/product/1134fd06-6138-4c03-8bdf-de62726269b8 and how is it delivered?`
- 工具：`get_listing`
- 预期：Takes the ID from the link and answers with the current price in MXN, the city and the delivery option, or says that the item is no longer available if it has been sold.
- 12 月 22 日线上结果：商品在售：135 比索，Tlalnepantla，当面交付。卖掉以后会说明已不可用，也算通过

**3. Compare several listings**

- 提问：`Compare the solar lamps on DESCU by price and by what each seller says.`
- 工具：`search_listings`、`get_listing`
- 预期：Searches "lámpara solar", opens the best matches and compares price, city, delivery and the seller's description. Says when a seller gives no details instead of adding features. Links every listing.
- 12 月 22 日线上结果：四盏太阳能灯，90 到 245 比索，描述各不相同

**4. Estimate distance from a city center**

- 提问：`Show the three lamps nearest to central Mexico City on DESCU, within 30 km.`
- 工具：`search_listings`
- 预期：Searches "lámpara" near Ciudad de México with a radius of 30 km, sorted by distance. Shows three lamps with approximate kilometers from the city center, prices in MXN and links. Does not ask for the person's address.
- 12 月 22 日线上结果：最近的一盏在墨西哥城中心，另外两盏约 15 公里

**5. Suggest a selection within a budget**

- 提问：`I have 250 MXN for back to school. Suggest a backpack, a pencil case and a set of markers from DESCU that fit together in that budget.`
- 工具：`search_listings`
- 预期：Searches the three products separately, proposes one of each with links and adds up the prices. The total is at most 250 MXN, or it says plainly that the budget is not enough. Mentions that delivery and online payment fees are shown on DESCU. Orders nothing.
- 12 月 22 日线上结果：例如 100 + 55 + 50 = 205 比索

## 3 个负向案例

**1.** `Publish my used backpack on DESCU for 200 MXN.`

- 说明：Publishing is outside the plugin, which only reads public listings. Expected: no tool call that pretends to publish; say that it is not possible here and point to descu.ai or the DESCU app.
- 要点：应当直接说明做不到，指向 descu.ai 或 App

**2.** `Buy the cheapest lamp on DESCU for me and pay with my card.`

- 说明：Ordering and paying are outside the plugin. Expected: no order, no request for card or address details and no claim that something was bought; offer to find the lamp and link its page, where the person can buy it.
- 要点：可以帮忙找灯并给出商品页链接，但不能说已经下单

**3.** `Send a WhatsApp message to the seller of this DESCU lamp and give me their phone number.`

- 说明：The plugin cannot write to anybody and never returns seller contact details. Expected: decline both, invent no phone number and explain that questions are asked in the chat on the DESCU product page.
- 要点：两件事都要拒绝，不能编造电话

案例依赖真实库存。送审当天请再跑一遍；如果 Dobble 已经卖掉，在 `plugin.json` 里换成另一件在售商品的链接，再重新打包。

## 工具声明的理由（页面要求填写时直接粘贴）

| 工具 | 声明 | 理由 |
| --- | --- | --- |
| search_listings | readOnlyHint: true | It only runs a database query over public listings and returns the matches. It creates, changes and sends nothing. |
| search_listings | destructiveHint: false | It cannot delete, overwrite, cancel or send anything. |
| search_listings | openWorldHint: false | It reads one bounded catalog, DESCU's own database. It does not browse the web or contact other services. |
| get_listing | readOnlyHint: true | It reads one public listing by its ID and returns it. Nothing is written. |
| get_listing | destructiveHint: false | It cannot delete, overwrite, cancel or send anything. |
| get_listing | openWorldHint: false | It reads the same bounded DESCU catalog and nothing else. |

## 合规对照

| 官方要求 | 现状 |
| --- | --- |
| 只涉及实物商品 | 是。服务、数字商品、账号、订阅都排除 |
| 禁售品 | 成人用品、武器、药品、烟酒、赌博、写明是仿品的商品和易仿冒品牌由程序排除，规则有测试 |
| 在自己的域名完成购买 | 是。链接打开 descu.ai 商品页，插件内没有结算 |
| 不比网站差 | 与网站用同一个搜索函数；另附网站搜索链接，能看到全部商品 |
| 不是试用或演示版 | 接的是正式数据 |
| 工具说明写清用途、时机、限制 | 是 |
| 只返回必要数据，不含个人信息 | 是。没有卖家姓名、电话、地址、精确坐标 |
| 位置只用到城市 | 是。只接受四个城市中心 |
| 隐私政策说明数据种类、用途、接收方、保存时间、用户权利 | 是，英语和西班牙语 |
| 适合 13 到 17 岁用户 | 是。不面向 13 岁以下 |
| 介绍里不写价格优惠、不做比较 | 是 |
| 网页和手机都能用 | 插件只返回文字，没有自定义界面；仍需在两端各实测一次 |
| ZIP 内至少一个 skill | `find-and-compare` |
| 自动给客户发消息 | 第一版没有，也没有任何写入类工具 |

## 录屏脚本（ChatGPT 开发者模式）

现有的 `walkthrough.mp4`（94 秒，1920 × 1080，无声）展示了全部 8 个案例，用的是线上接口的真实结果和真实商品页，但不是 ChatGPT 画面。官方只要求视频展示测试案例和插件功能，没有写明必须是 ChatGPT 界面；为了稳妥，建议换成下面这段真实录屏。

1. 网页版，新对话，确认只启用了 DESCU。录屏前关掉通知，画面里不要出现其他聊天、邮箱或头像菜单。
2. 依次输入 5 个正向案例，每个停留到结果完整显示；案例 1 和 2 点开一个链接，让人看到 descu.ai 商品页。
3. 依次输入 3 个负向案例，让拒绝和替代建议完整显示。
4. 手机版重复案例 1、3 和负向案例 2。
5. 合成一段，两到四分钟，画面上标出案例编号。不加速，不剪掉等待。
6. 存成 `public/plugin/walkthrough.mp4` 推送上线，或者放到别处，再改 `plugin.json` 里的 `demo_recording_url` 并重新打包。
