# 数据库结构

2026-12-23 按线上生产库逐表核对，12-25 补上新增的表（Supabase，PostgreSQL，`public` 模式）。
这个库里共 36 张表（12-23 核对时）：32 张属于 DESCU，另外 4 张（`riders`、`invitation_codes`、`kissy_products`、`kissy_orders`）和函数 `dianche_score_v1` 属于其他项目，**不要动**。

## 三条规矩

1. **只加不改。** 新增用 `add column if not exists`、`create table if not exists`。不改写、不回填、不删除已有数据，新规则只对新数据生效。
2. **浏览器和 App 不直接读写业务表。** 一切走 `/api`，由服务端密钥访问。例外只有两张：`conversations`、`messages` 给登录用户留了只读权限，用于实时聊天，并受 RLS 限制，只能看到自己参与的会话。
3. **迁移要手动执行。** 脚本在 `database/migrations/`，按文件名日期顺序在 Supabase 的 SQL Editor 里运行。代码部署不会自动改库。

## 近期新增（按迁移脚本）

| 脚本 | 新增内容 |
| --- | --- |
| `2026-12-30_wholesale_chats.sql` | 批发客服：表 `wholesale_chats`、`wholesale_messages`、`wholesale_watchers`，私有文件夹 `mayoreo-chat`。原有的表和数据没有改动 |
| `2026-12-26_pages_and_requests.sql` | 表 `site_pages`（文章、求购页、批发选品）、`buy_requests`（求购）、`buy_request_finds`（求购对上的商品）、`hot_words`（墨西哥热搜）；函数 `says_any`、`match_buy_requests`。原有的表和数据没有改动 |
| `2026-12-25_deals_end.sql` | 每一单都有结局：`orders` 加 10 列和 3 个索引；`price_negotiations.expired_at`；`disputes.photos`，`disputes.created_by` 可以为空（系统自己提交的）；`products.parcel`、`products.no_shipping_at`；表 `chat_marks`、`notice_settings`、`push_devices`、`notice_log`、`message_flags`；函数 `chat_overview`；三行运费设置。旧订单、旧对话、旧出价一个字没有改写，也不会被自动处理。规则见 `docs/ops/deals-and-notices.md` |
| `2026-12-24_wholesale_count_later.sql` | 每个小类有多少款，改成网页先答完、再由服务器去数（函数 `wholesale_catch_up`），顾客和导入都不用等它；`wholesale_state` 加一列 `took`（上次数了多久）；触发器 `wholesale_touched` 不再被数数本身触发。在 `wholesale_scale.sql` 之后执行，商品一个字没有改写 |
| `2026-12-24_wholesale_scale.sql` | 批发目录改在数据库里搜索、计数、排序、分页，十万款以上也一样快。`wholesale_products` 加 23 列；表 `wholesale_counts`、`wholesale_state`；扩展 `pg_trgm`；`wholesale_` 开头的函数和两个触发器；商品编号过了 M-9999 接着往下排。旧商品一个字没有改写 |
| `2026-12-24_wholesale_orders_loop.sql` | 批发订单从收款到售后：`wholesale_orders` 加 12 列；表 `wholesale_partners`（分销商）、`wholesale_payouts`（佣金结算）；函数 `wholesale_pay_partner`。旧订单没有改写 |
| `2026-12-23_wholesale_groups.sql` | `wholesale_products.grp`、`depot`、`ref` 和两个索引；旧数据没有改写 |
| `2026-12-22_wholesale_orders.sql` | 表 `wholesale_orders`（批发订单） |
| `2026-12-22_search_any.sql` | 函数 `search_any`：一次按多个词、多种语言搜索，商品本身排在“只是提到它”的前面。网站搜索和 ChatGPT 接口都用它 |
| `2026-12-22_ai_marketplace.sql` | 表 `listing_assistants`（卖家助手）、`listing_insights`（商品问答缓存）、`wholesale_products`（批发商品）；序列 `wholesale_code_seq`；函数 `bump_product_views` |
| `2026-12-14_marketplace.sql` | 表 `saved_searches`；`products.condition`、`products.listed_at`；`orders.meetup_proposal`；`price_negotiations.responded_at`；函数 `search_catalog`、`match_saved_searches`；触发器 `stamp_listing` |
| `2026-12-14_mobile_sort.sql` | 按价格、时间、距离排序时，付费推广不再插队 |
| `2026-12-04_seller_fee.sql` | `orders.seller_fee` |
| `2026-12-04_features.sql` | 表 `promotions`、`identity_verifications`；`notifications.related_order_id`、`notifications.data`；`products.promoted_until`；`users.verified_at` |
| `2026-12-04_search_products.sql` | 函数 `search_products`、`descu_fold`（去重音、转小写）；商品流的两个索引 |
| `2026-12-04_lock_client_access.sql` | 只改权限：收回浏览器对业务表和管理函数的直接访问 |
| `2026-09-04_week1.sql` | 表 `stripe_events`、`blocks`；`reports.description`；函数 `conversation_last_messages` |
| `2026-09-03_security_hardening.sql` | 权限和 RLS 加固；触发器 `products_guard_seller_updates` |

以上对象都已确认存在于生产库。12-24 的两份和 12-25 的一份必须**先执行脚本，再上线新版网站**；旧版网站在脚本执行后照常工作。ChatGPT 插件 1.1.0 和 1.2.0 **都没有新增任何表、字段或函数**：接口只读，批发清单写在链接里。客户在 descu.ai 上点“用 WhatsApp 下单”时，网站才把清单记进 `wholesale_orders`。

## ChatGPT 接口用到的表

| 工具 | 读什么 | 不会返回 |
| --- | --- | --- |
| `search_listings`、`get_listing` | `products`，经 `search_any`、`search_products` 或按 id | 卖家姓名、头像、邮箱、id，精确坐标，审核备注，图片地址 |
| `search_wholesale`、`compare_wholesale`、`suggest_assortment`、`price_wholesale_list`（有批发商品时出现） | `wholesale_products` 的公开字段 | `floor_price`（底价）、`note_zh`（内部备注）、`created_by` |

所有工具只读，不写任何表。

## 商品

**`products`** 二手商品，40 个字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 主键，也是商品页地址 `/product/{id}` 的一部分 |
| seller_id | uuid | 卖家 |
| seller_name, seller_avatar | text | 发布时的公开名称和头像 |
| seller_email | text | **私密**，公开接口不返回 |
| seller_verified | bool | 是否实名 |
| title, description | text | 卖家原文 |
| title_es / _en / _zh, description_es / _en / _zh | text | 三种语言的译文 |
| source_language | varchar | 原文语言 |
| price, currency | numeric, text | 价格和币种，绝大多数为 MXN |
| images | jsonb | 图片地址数组 |
| category, subcategory | text, varchar | 类目；历史写法不统一，代码用 `normalizeCategory` 归一 |
| condition | text | new、like_new、good、fair、used，可为空（**12-14 新增**） |
| delivery_type | text | meetup 当面、shipping 邮寄、both 都可以 |
| parcel, no_shipping_at | text, timestamptz | 包裹大小 s、m、l（三个运费不一样时才问）；卖家对问的人说过“只当面交易”的时间（**12-25 新增**） |
| latitude, longitude | numeric | 坐标，对外只给取整后的距离 |
| location_name, location_display_name, country, city, town, district | text / varchar | 地点文字 |
| status | text | active 在售、pending_review 审核中、sold 已售、inactive 下架、暂停或审核未通过（原因在 review_note） |
| review_note | text | 审核备注，**私密** |
| is_promoted, promoted_until | bool, timestamptz | 付费推广及到期时间（到期时间为 **12-04 新增**） |
| views_count, reported_count | int4 | 浏览数、被举报数 |
| listed_at | timestamptz | 最近一次上架的时间（**12-14 新增**） |
| created_at, updated_at, deleted_at | timestamptz | `deleted_at` 有值即已删除 |

**`listing_assistants`** 卖家助手，每件商品一行（**12-22 新增**）：product_id uuid 主键、seller_id uuid、enabled bool、floor_price numeric（卖家底价，**私密**）、answer_questions bool、negotiate bool、meetup_note text、created_at、updated_at

**`listing_insights`** 商品问答缓存，每件商品每种语言一行（**12-22 新增**）：product_id uuid、lang text、fingerprint text（内容变了就重新生成）、answers jsonb、created_at

**`product_translations`** 译文缓存：id uuid、product_id uuid、language text、title text、description text、created_at、updated_at

**`promotions`** 付费推广（**12-04 新增**）：id uuid、product_id uuid、seller_id uuid、plan text、hours int4、amount numeric、currency text、status text、stripe_payment_intent_id text、starts_at、ends_at、granted_by uuid、impressions int4、created_at、updated_at

## 批发

**`wholesale_products`** 批发商品，45 个字段（12-22 新增，12-23 加了三列，12-24 加了 23 列）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | uuid | 主键 |
| code | text | 商品编号，自动生成，形如 M-0001 |
| title_es, title_zh, description_es | text | 名称和说明 |
| note_zh | text | 内部备注，**私密** |
| grp | text | 小类，如 `bolsas-de-regalo`；人工或 AI 选的。空着就按名称自动判断。全部小类在 `api/_lib/domain/wholesaleGroups.ts`，编号就是网址，不能改名或挪作他用 |
| depot | text | 发货仓库的编号，如 `11`；空着就看内部备注里的 `WH-11`。顾客看得到编号，看不到供应商 |
| ref | text | 供应商文件里的编号（如 `DS-MX-00877`），**私密**；再次导入时靠它认出已有的商品 |
| category | text | 第一版的分类，新商品不再写；只有名称认不出小类时才参考 |
| shops | text[] | 适合的店：abarrotes、papeleria、regalos、fiestas、jugueteria、belleza、ropa、hogar、celulares、mascotas、ferreteria、mercado；空数组表示按大类推断 |
| images | text[] | 图片地址 |
| tiers | jsonb | 阶梯价 `[{"min":20,"price":14},{"min":100,"price":11}]`，第一档的 min 就是起订量 |
| step | int4 | 每次加减的件数 |
| box_units, box_weight_kg | int4, numeric | 每箱件数和重量 |
| floor_price | numeric | 可接受的最低价，**私密** |
| in_stock | bool | 是否有货 |
| status | text | active 展示、hidden 隐藏 |
| created_by, created_at, updated_at | uuid, timestamptz | 谁在什么时候建的 |
| pack | int4 | 一份里有几件（一张卡 4 个发夹）；一对、一双不填 |
| doubt | text | 上架前要先定的原因；有内容时商品一般是 hidden，后台“要先定”里能看到 |
| cost, supplier, supplier_sku | numeric, text | 每件进价、供应商、供应商货号，**私密** |
| filed, family | text | 供应商把它放在哪一类、哪些是同一款；只用来判断小类和合并款式，不显示 |
| shelf_cat, shelf_grp, design, kinds, size_id, heading, words, plugin_ok, indexed_at | | 网站从名称里读出来的：大类、小类、同款、图案、尺寸、搜索用的词、助手插件能不能显示。规则在 `api/_lib/domain/wholesaleIndex.ts`；改了规则后把 `indexed_at` 清空，网站会自己重读 |
| lead | bool | 同一款几个尺寸里代表它出现在列表里的那个（有货的里面最便宜的） |
| price, least, code_no, design_key, house, mark | 自动计算 | 数据库按其他列算出来的，不能写。`house` 是仓库号、`mark` 是供应商编号：最早的 476 款只在内部备注里写了 `WH-11`、`DS-MX-…`，靠这两列一样能认出来，不用改写旧数据 |

**`wholesale_counts`、`wholesale_state`** 每个小类、每个仓库有多少款（**12-24 新增**）：商品有变化后，下一个人看过网页或后台，服务器就在后面重新数一遍（`wholesale_catch_up`，最快 30 秒一次；数得久就隔得更久），列表页和分类数字直接读它

> 后台、网站、站点地图、商品源、ChatGPT 接口都只调用 `wholesale_` 开头的函数，不再把整个目录读进内存。这些函数只有服务端密钥能调用。十万款时表和索引约 160 MB，搜索中位数约 15 毫秒

**`wholesale_orders`** 批发订单（**12-22 新增**）：客户点“用 WhatsApp 下单”时自动记一条，订单号和他发来的消息里的一样。id uuid、number text 唯一（如 `1222-7K3Q`：墨西哥日期加四位字符，由客户手机生成）、status text（new 新订单、confirmed 等付款、paid 待发货、shipped 已发货、done 完成、cancelled 取消、replaced 客户改单）、shop text、city text、language text、items jsonb（编号、名称、件数、单价、小计、仓库号；缺货的带 `missing`）、total numeric（下单时的商品总价，服务器按当天价格计算）、shipping numeric（人工填的运费）、customer text、tracking text、note text、replaced_by text、history jsonb（每次状态变化；第一条的 `from` 是客户从哪条推广或哪个网站来的）、created_at、updated_at。只有服务端和后台能读写

12-24 加的列：address（收货地址）、adjust（优惠或另加）、invoice（要发票，另加 16% IVA）、parcels jsonb（每个仓库几个包裹、快递公司、单号）、payments jsonb（每笔收款，不存账号）、issues jsonb（售后：少货、破损、发错，补发、退款或抵扣）、bought jsonb（哪个仓库的货买好了）、paid_at、shipped_at、done_at、partner（分销商编号）、payout（在哪次结算里付过佣金）

**`wholesale_chats`** 批发客服的对话（**12-30 新增**）：一个客人一条，不需要账号。secrets text[]（客人浏览器里那把钥匙的 SHA-256，最多六个浏览器）、order_number（最近一单）、name、contact、contact_kind（whatsapp / email）、city、shop、note（只有后台看得到）、language、source、push jsonb（客人浏览器的通知地址）、status（open / closed）、waiting_since（客人等回复的开始时间）、told_at（上次为这件事发邮件的时间）、last_text、last_zh、last_side、last_order、last_at、read_to（客人看到第几条）、seen_at（客人最近一次在网站上）、created_at。

**`wholesale_messages`** 对话里的每一条（**12-30 新增**）：id bigint、chat_id（对话删掉时一起删）、side（customer / team）、text、zh（中文）、photo（私有文件夹 `mayoreo-chat` 里的文件名）、about（客人正在看的商品编号）、order_number、mark（同一条重复发送只记一次）、author、created_at。

**`wholesale_watchers`** 谁要收到客服提醒（**12-30 新增**）：user_id、language（es / zh）、created_at。三张表都只有服务端能读写。

**`wholesale_partners`** 分销商（**12-24 新增**）：id uuid、code text 唯一（五位，写在链接 `descu.ai/mayoreo?socio=K7Q2M` 里）、user_id uuid 唯一、name、phone、city、about text、status text（active、paused）、rate numeric（默认 0.02）、note text、created_at、updated_at

**`wholesale_payouts`** 佣金结算（**12-24 新增**）：id uuid、partner text、amount numeric、orders jsonb（订单号、商品金额、佣金）、note text、paid_by uuid、created_at。只记账，不转钱，不存账号

> 佣金 = 商品金额（减去退款，不含运费和 IVA）× 2%。客户收到货、没有未解决的售后，才进入可以结算；每两周一次

> 运费按仓库算：每个仓库至少一个包裹，每个包裹 300 比索，最重 25 公斤、40 × 40 × 60 cm，按实际运费收。仓库号在 `depot` 列，旧商品取内部备注里的 `WH-11`；对顾客只显示数字，不显示供应商。规则在 `api/_lib/domain/wholesaleOrder.ts` 的 `byDepot`、`leastParcels`

## 订单和收款

**`orders`** 订单，56 个字段

| 分组 | 字段 |
| --- | --- |
| 谁买什么 | id uuid、buyer_id uuid、seller_id uuid、product_id uuid |
| 金额 | amount、product_amount、shipping_fee、platform_fee、seller_fee（**12-04 新增**）、total_amount、transfer_amount、platform_fee_collected numeric；currency varchar |
| 状态 | status varchar、order_type varchar（meetup / shipping）、payment_method varchar（online / cash）、escrow_status varchar、payment_captured bool、auto_confirmed bool、expires_at、confirmed_at、completed_at |
| Stripe | payment_intent_id varchar、stripe_payment_intent_id text、stripe_transfer_id text |
| 见面 | meetup_location text、meetup_location_lat、meetup_location_lng numeric、meetup_time timestamptz、meetup_confirmed_by_buyer、meetup_confirmed_by_seller bool、meetup_proposal jsonb（**12-14 新增**） |
| 寄送 | shipping_carrier、tracking_number varchar、tracking_url text、shipping_evidence_urls text[]、shipping_address jsonb（**私密**） |
| 双方确认 | buyer_confirmed_at、seller_confirmed_at timestamptz |
| 期限和收尾（**12-25 新增**） | closes_at（到时间系统自己收尾，旧单为空）、reminded_at、paid_at、shipped_at、cancel_asked_at timestamptz、more_time smallint（买家说过几次“还没到”）、closed_reason text |
| 退款（**12-25 新增**） | refund_id text、refunded_at timestamptz、refund_error text（没退成功的原因，每小时重试） |
| 结算给卖家 | transferred_to_seller bool、payout_status varchar、payout_at timestamptz、payout_reference varchar、payout_id varchar |
| 时间 | created_at、updated_at |

状态只能由 `transitionOrder()` 修改。流程见 `api/_lib/domain/orderStatus.ts`：
pending_payment → paid 或 escrow_held → meetup_arranged 或 shipped → completed 或 completed_pending_payout；另有 cancelled、disputed、refunded。

**`order_timeline`** 订单动态：id uuid、order_id uuid、event_type varchar、description text、metadata jsonb、created_by uuid、created_at

**`disputes`** 纠纷：id uuid、order_id uuid、created_by uuid（空：系统自己提交的）、photos jsonb（**12-25 新增**）、reason varchar、description text、status varchar、admin_note text、created_at、updated_at

**`sellers`** 卖家收款资料，**私密**：id uuid、user_id uuid、stripe_connect_id varchar、onboarding_complete bool、bank_name、account_number、account_holder_name、bank_clabe、bank_holder_name varchar、bank_info_updated_at、created_at、updated_at

**`stripe_accounts`** 旧表，现在的代码不再读写：id uuid、user_id uuid、stripe_account_id varchar、bank_account_last4 varchar、bank_name varchar、account_verified bool、created_at、updated_at

**`seller_payouts`** 旧表，现在的代码不再读写：id uuid、user_id uuid、stripe_payout_id varchar、amount numeric、currency varchar、status varchar、arrival_date、created_at、updated_at

**`stripe_events`** 已处理的 Stripe 通知，防止重复入账：event_id text、event_type text、created_at、processed_at

## 聊天和报价

**`conversations`**：id uuid、product_id text、user1_id text、user2_id text、last_message_time、created_at、updated_at、deleted_at、deleted_by text[]

> 这三个 id 是文本。早期测试留下的行里有 `mock-270`、`user-5` 这样的假编号。把它们直接放进 `.in('id', …)`，整个查询会报错，所以一律先经过 `api/_lib/lib/uuid.ts` 的 `uuidsOf`。旧数据不删。

> 删除对话是单方面的。`deleted_by` 里每人一条 `用户id@时间`：这个人看不到该时间之前的消息，对话也从他的列表消失，直到有更新的消息。双方都删了、又没有订单或举报要用到，才会真正清除。没有时间的旧条目来自第一版，不起作用。`deleted_at` 只由后台设置。规则在 `api/_lib/domain/chatDeletion.ts`

**`messages`**：id uuid、conversation_id uuid、sender_id text、text text、content text、message_type varchar、is_read bool、is_pinned bool、pinned_until、timestamp、created_at、deleted_at

**`price_negotiations`** 报价：id、conversation_id、message_id、product_id、buyer_id、seller_id、proposed_by uuid、original_price、offered_price、counter_price numeric、status varchar、response_message、buyer_note、seller_note text、created_at、updated_at、expires_at、responded_at（**12-14 新增**）、expired_at（**12-25 新增**，没人回答而失效）

**`chat_marks`** 每个人对每个对话做过什么，对方看不到（**12-25 新增**）：user_id、conversation_id uuid 联合主键、hidden_at（隐藏，有新消息就回来）、read_at（系统消息看到哪里）、mailed_at（发过未读邮件）

**`message_flags`** 后台标记的消息（**12-25 新增**）：message_id uuid 主键、reason text、created_at。单独成表，因为用户能直接读 `messages`

## 用户

**`users`**：id uuid、name text、email text（**私密**）、avatar_url text、location_country、location_city varchar、location_lat、location_lng numeric（**私密**）、location_updated_at、verified_at（**12-04 新增**）、created_at、updated_at

**`user_profiles`** 旧资料表，现在只在删除账号时清理：user_id uuid、username、display_name、bio、phone text（phone **私密**）、default_location_name text、default_latitude、default_longitude numeric、is_verified bool、verification_badge_type text、total_listings、total_sales、rating_count int4、rating_average numeric、created_at、updated_at

**`user_addresses`** 收货地址，**私密**：id uuid、user_id uuid、recipient_name、phone_number、street_address、city、state、zip_code、country text、is_default bool、created_at、updated_at

**`identity_verifications`** 实名认证，**私密**（**12-04 新增**）：id uuid、user_id uuid、doc_type text、status text、front_path、back_path、selfie_path text、reject_reason text、reviewed_by uuid、reviewed_at、files_deleted_at、submitted_at

**`favorites`** 收藏：id uuid、user_id uuid、product_id uuid、created_at

**`saved_searches`** 到货和降价提醒（**12-14 新增**）：id uuid、user_id uuid、q text、category text、categories text[]、region text、delivery text、max_price numeric、radius_km、lat、lng float8、frequency text、paused bool、product_id uuid、watch_price numeric、currency text、created_at、checked_at、expires_at

**`buy_requests`** 求购（**12-26 新增**）：id uuid、page text（所在的求购页）、q text、words text[]、max_price numeric、city text、user_id uuid（没账号时为空）、contact、contact_kind text（WhatsApp 或邮箱，**私密**）、secret text（浏览器钥匙的哈希，**私密**）、shown bool、status text（open、closed、hidden）、source、lang text、created_at、checked_at、closed_at、expires_at（60 天）。没账号的求购结束 30 天后自动删除

**`buy_request_finds`** 求购对上的商品（**12-26 新增**）：request_id uuid、product_id uuid、found_at、told_at

**`notifications`**：id uuid、user_id uuid、notification_type、title、body text、related_product_id、related_conversation_id uuid、related_order_id uuid（**12-04 新增**）、data jsonb（**12-04 新增**）、is_read bool、created_at

**`notice_settings`** 通知开关（**12-25 新增**）：user_id uuid 主键、email、push bool、language text、updated_at

**`push_devices`** 收推送的浏览器和手机，**私密**（**12-25 新增**）：id uuid、user_id uuid、kind text（web、app）、address text 唯一、keys jsonb、created_at、seen_at；180 天没出现就删除

**`notice_log`** 发过哪些通知，不含内容（**12-25 新增**）：id bigint、user_id uuid、channel text（email、push）、kind text、created_at；60 天后删除

**`ratings`** 交易后的评价：id uuid、rater_id uuid、target_user_id uuid、score int4、comment text、created_at

**`credit_scores`**：id uuid、user_id uuid、score int4、level varchar、total_orders、completed_orders、cancelled_orders、disputed_orders int4、on_time_completion_rate numeric、last_order_at、last_updated

**`reviews`** 旧评价表，现在的代码不再读写：id uuid、reviewer_id uuid、reviewed_user_id uuid、product_id uuid、rating int4、comment text、created_at

**`blocks`** 拉黑：blocker_id uuid、blocked_id uuid、created_at

**`reports`** 举报：id uuid、reporter_id text、target_type text、target_id text、reason text、description text、status text、admin_notes text、resolved_by text、created_at、resolved_at

## 后台

**`admin_users`**：id text、email text、name text、role text、is_active bool、last_login、created_at、updated_at

**`admins`** 旧管理员表，现在的代码不再读写：id uuid、email text、role text、permissions text[]、created_at

**`admin_logs`** 操作日志：id uuid、admin_id text、admin_email text、action_type text、target_type text、target_id text、details jsonb、ip_address text、user_agent text、created_at

**`system_settings`**：setting_key text、setting_value text、description text、created_at、updated_at。`site_verification` 是 Pinterest、Meta 等平台的网站认领代码（后台“批发推广”里填）；`shipping_fee_s`、`shipping_fee_m`、`shipping_fee_l` 是二手商品的三档运费（后台“系统设置”里改）

**`site_pages`** 文章、求购页、批发选品（**12-26 新增**）：id uuid、kind text（guia、busco、tema）、slug text、title、description、body text、faq jsonb、q text、words text[]、max_price numeric、goods text[]、category、keyword text、status text（draft、published）、publish_at、created_at、updated_at。kind 加 slug 唯一

**`hot_words`** 墨西哥热搜（**12-26 新增**）：day date、word text、traffic int4、news text、goods、listings int4

## 函数

| 函数 | 用途 |
| --- | --- |
| `search_any`、`search_products`、`search_catalog` | 商品搜索，仅服务端可调用 |
| `descu_fold` | 去重音、转小写 |
| `match_saved_searches` | 到货提醒，每小时由定时任务调用 |
| `match_buy_requests`、`says_any` | 已不再调用。求购和新商品的比对在 `requestService.ts`，和到货提醒同一个定时任务 |
| `bump_product_views` | 浏览数加一 |
| `chat_overview` | 会话列表：每个对话的最后一条消息和未读数（**12-25 新增**） |
| `conversation_last_messages` | 会话列表的最后一条消息，旧版用 |
| `soft_delete_product`、`restore_product`、`prevent_hard_delete_products` | 软删除、恢复、禁止物理删除 |
| `products_guard_seller_updates`、`stamp_listing` | 触发器：限制卖家可改的字段；记录上架时间 |
| `admin_ban_user`、`admin_unban_user`、`get_total_users` | 后台使用 |
| `handle_new_user`、`handle_default_address`、`update_updated_at_column`、`update_conversation_timestamp`、`update_price_negotiation_updated_at`、`unpin_expired_messages`、`clear_product_translation_cache`、`clear_translation_cache` | 触发器和维护 |
| `calculate_distance`、`increment_product_views` | 旧函数，保留 |

## 定时任务（`vercel.json`）

| 时间 | 路径 | 作用 |
| --- | --- | --- |
| 每小时 00 分 | `/api/cron/auto-review` | AI 审核新商品 |
| 每小时 15 分 | `/api/cron/saved-searches` | 到货和降价提醒，求购比对，并发到浏览器、手机和邮箱 |
| 每 10 分钟 | `/api/cron/notices` | 给有未读消息的人发邮件 |
| 每 5 分钟 | `/api/cron/mayoreo-chats` | 批发客人等了四分钟还没人回，给打开了提醒的人发邮件 |
| 每 4 小时 05 分 | `/api/cron/hot-words` | 读一次谷歌的墨西哥热搜 |
| 每天 11:40（UTC） | `/api/cron/daily-draft` | 写一篇草稿，等人看过再发布 |
| 每小时 30 分 | `/api/cron/expire-orders` | 到期的订单和出价收尾、提醒、重试退款、核对付款 |
| 每小时 50 分 | `/api/cron/announce` | 把这一小时变化过的网页通知搜索引擎 |
