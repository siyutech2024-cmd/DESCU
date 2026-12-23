# 项目现状

2026-12-23。DESCU 是面向墨西哥的二手交易平台，也向小店批发商品。网页和 Android 共用一套界面，支持西班牙语、英语、中文。

技术：React 18、Vite、Tailwind；Express 运行在 Vercel；Supabase（登录、数据库、实时消息、图片）；Stripe；Capacitor 8。代码结构见 [../ARCHITECTURE.md](../ARCHITECTURE.md)。

## 地址

| 用途 | 地址 |
| --- | --- |
| 网站 | https://descu.ai |
| 搜索 | https://descu.ai/buscar?q=mochila （可加 `min`、`max`、`d=shipping` 或 `d=meetup`、`sort`） |
| 商品页 | https://descu.ai/product/{id} |
| 批发目录 | https://descu.ai/mayoreo （可加 `tienda`、`monto`） |
| 批发分类 | https://descu.ai/mayoreo/c/bolsas-de-regalo |
| 批发商品 | https://descu.ai/mayoreo/M-0443 |
| 批发清单 | https://descu.ai/mayoreo?tienda=papeleria&lista=M-0443.60_M-0445.24 （商品编号.件数，用 `_` 连接；整份清单就在链接里） |
| 运作说明 | https://descu.ai/como-funciona |
| 网站隐私政策 | https://descu.ai/privacy-policy |
| 插件隐私、条款、客服 | https://descu.ai/plugin/privacy.html 、https://descu.ai/plugin/terms.html 、https://descu.ai/plugin/support.html |
| Android | Google Play，包名 `com.venya.marketplace`，1.7（14）于 12 月 22 日提交审核 |

## 对外接口（都不需要密钥，只读）

| 接口 | 用途 |
| --- | --- |
| `POST /api/chatgpt/mcp` | ChatGPT 插件专用：只展示允许的实物商品，不含卖家信息 |
| `POST /api/mcp` | 通用 MCP：全部在售商品，含卖家公开名称 |
| `GET /api/agent/search`、`GET /api/agent/listings/{id}` | 同样内容的普通 JSON 接口 |
| `GET /api/openapi.json` | 上面两个接口的 OpenAPI 3.1 说明 |
| `GET /api/products`、`GET /api/products/{id}` | 网站使用的商品接口 |
| `GET /api/mayoreo/products` | 批发商品公开字段，按分类、关键词、页码取 |
| `GET /llms-full.txt`、`/llms-mayoreo.txt` | 给 AI 读的完整文字目录：二手、批发 |
| `GET /feeds/openai-mayoreo.jsonl` | 批发商品，按 OpenAI 商品数据格式，每小时更新。提交需要 OpenAI 批准的商家身份 |
| `GET /api/health` | 运行状态和提交号 |

其余 `/api/*` 需要登录，或者只给后台使用。

## 已上线的功能

**买东西**
- 用文字、语音或照片说出想要什么，任意语言都能理解；可带预算、距离、是否邮寄
- 推荐最合适的一件并说明理由；没有结果时给出相近的东西
- 收藏；到货和降价提醒
- 商品页直接提问，答案只来自商品信息；和卖家聊天、出价
- 当面交付付现金，或在线刷卡，由平台保管到买家确认收货
- 订单进度、纠纷处理、交易后评价

**卖东西**
- 拍照发布：自动写名称、描述、类目和二手参考价，卖家确认后发布，经审核上架
- 编辑、暂停、标记售出、删除
- 可选的卖家助手：按底价议价、回答问题，会表明自己是助手，成交由卖家决定
- 付费推广；实名认证；收款账户

**批发 Mayoreo**
- 476 款商品、223 个设计，都是礼品袋；分类和目录按 8,000 款设计
- 按分类、图案、尺寸、关键词找货，或者选店铺类型和预算自动配货
- 选好的清单有自己的链接：不用登录，任何手机打开都是同一份，改动后链接跟着变
- “用 WhatsApp 下单”会带上订单号、商品明细、总价和清单链接，由客户自己发给销售；后台同时有订单记录
- 运费按仓库算：每个仓库至少一个包裹，每个 300 比索，最重 25 公斤、40 × 40 × 60 cm，付款前由销售确认
- 清单里的商品没有了，页面会说明少了几种
- 后台：批量导入、分类、改价、订单、推广

**账号和后台**
- Google 登录、站内通知、自助删除账号
- 后台：商品审核、用户、订单、纠纷、打款、实名、举报、批发

**费用**：发布免费，当面现金交易不收费。在线付款时买家多付 5%，卖家付 5% 加 5 比索；邮寄统一 50 比索。

## ChatGPT 里能做的

| 能 | 不能 |
| --- | --- |
| 按商品、预算、交付方式、与市中心的距离搜索，一页页往下看 | 发布商品 |
| 比较几件商品，包括卖家的描述 | 给卖家或客户发消息 |
| 在预算内给出搭配建议 | 预订、下单、付款 |
| 用 descu.ai 商品链接查当前价格和是否在售 | 提供卖家电话、地址等联系方式 |
| 按商品或分类翻完整个批发目录，比较同款不同尺寸，含起订量和阶梯价 | 承诺库存、最终运费、到货时间 |
| 按店铺类型和预算给出首批进货建议，附最低运费 | 给出销售电话或 WhatsApp 链接 |
| 把选好的批发商品变成一份清单链接 | |

二手商品的比较和建议由 ChatGPT 根据只读工具的结果完成；批发的报价和配货由接口计算，和网页用同一段代码。做法写在两个 skill 里。

2026-12-23 线上逐件核对：

- 二手：在售 830 件，ChatGPT 里能找到 738 件（墨西哥城 201 件、Tlalnepantla 534 件、Buenavista 3 件；当面交付 714 件、邮寄 24 件）。不展示的 92 件是成人用品、医疗器械和药品、刀具和玩具枪、容易仿冒的品牌、付费推广，以及名称看不出是什么的商品
- 批发：476 款全部能找到
