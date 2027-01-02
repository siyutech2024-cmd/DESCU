# DESCU 管理员后台使用文档

## 📚 目录
- [系统概述](#系统概述)
- [快速开始](#快速开始)
- [数据库设置](#数据库设置)
- [管理员账号设置](#管理员账号设置)
- [功能使用](#功能使用)
- [API接口](#api接口)
- [常见问题](#常见问题)

---

## 系统概述

DESCU管理员后台是一个功能完善的后台管理系统，用于管理DESCU二手交易平台的所有数据和运营。

### 主要功能
- 📊 **仪表板**: 实时统计数据和关键指标
- 🛍️ **商品管理**: 完整的CRUD操作，状态管理，推广设置
- 👥 **用户管理**: 用户认证，封禁管理
- 💬 **消息监控**: 对话监控，违规内容管理
- 📈 **数据报表**: 统计分析和数据导出

### 技术栈
- 前端: React + TypeScript + Vite
- 后端: Node.js + Express
- 数据库: Supabase (PostgreSQL)
- 认证: Supabase Auth (Google OAuth)

---

## 快速开始

### 1. 数据库迁移

首先，运行数据库迁移脚本创建必要的表和视图：

1. 登录到您的[Supabase Dashboard](https://supabase.com/dashboard)
2. 进入您的项目
3. 点击左侧菜单的 **SQL Editor**
4. 打开项目中的 `server/admin-migration.sql` 文件
5. 复制所有内容并粘贴到SQL编辑器
6. 点击 **Run** 执行脚本

### 2. 安装依赖

确保已安装所有依赖：

```bash
# 安装前端依赖
npm install

# 安装后端依赖
cd server
npm install
```

### 3. 启动服务

```bash
# 启动后端服务（在server目录）
cd server
npm run dev

# 启动前端服务（在根目录）
npm run dev
```

### 4. 访问管理后台

访问 `http://localhost:5173/admin/login` 进入管理后台登录页面

---

## 管理员账号设置

### 方式一：通过Supabase Dashboard设置

1. 登录 [Supabase Dashboard](https://supabase.com/dashboard)
2. 进入您的项目
3. 点击左侧菜单的 **Authentication** → **Users**
4. 找到要设置为管理员的用户
5. 点击用户进入详情页
6. 在 **User Metadata** 部分，点击 **Edit**
7. 添加以下元数据：

```json
{
  "role": "admin",
  "permissions": ["all"]
}
```

或设置为超级管理员：

```json
{
  "role": "super_admin",
  "permissions": ["all"]
}
```

8. 点击 **Save** 保存

### 方式二：通过SQL设置

在Supabase SQL Editor中运行：

```sql
-- 将特定用户设置为管理员
UPDATE auth.users
SET raw_user_meta_data = jsonb_set(
  COALESCE(raw_user_meta_data, '{}'::jsonb),
  '{role}',
  '"admin"'
)
WHERE email = '你的管理员邮箱@example.com';

-- 设置权限
UPDATE auth.users
SET raw_user_meta_data = jsonb_set(
  raw_user_meta_data,
  '{permissions}',
  '["all"]'::jsonb
)
WHERE email = '你的管理员邮箱@example.com';
```

---

## 功能使用

### 仪表板 (Dashboard)

访问路径: `/admin/dashboard`

#### 功能说明
- **统计卡片**: 显示商品、用户、消息、对话的总数和今日新增
- **7天趋势图**: 展示最近7天的商品发布趋势
- **分类分布**: 各商品分类的占比
- **最新商品**: 最近发布的商品列表

### 商品管理

访问路径: `/admin/products`

#### 可用操作
1. **查看商品列表**: 分页浏览所有商品
2. **搜索商品**: 按标题、卖家搜索
3. **筛选商品**: 按分类、状态、推广状态筛选
4. **编辑商品**: 修改商品信息
5. **删除商品**: 软删除商品（可恢复）
6. **更改状态**: 设置为活跃、非活跃或待审核
7. **推广商品**: 设置或取消商品推广
8. **批量操作**: 批量删除、激活、推广商品

#### API示例

```typescript
// 获取商品列表
const result = await adminApi.getProducts({
  page: 1,
  limit: 20,
  category: 'electronics',
  status: 'active'
});

// 更新商品状态
await adminApi.updateProductStatus(productId, 'inactive');

// 设置推广
await adminApi.updateProductPromotion(productId, true);
```

### 批发

左侧菜单“批发”下面有五项：批发客服、批发订单、批发商品、批发推广、批发分销。

#### 批发客服
客人在批发页面点右下角的聊天按钮写信，或者下了单，就会出现在这里。

1. 第一次用，手机和电脑各点一次“打开提醒”：有新消息或新订单会弹出来，页面关着也会。iPhone 的浏览器弹不出来。接好发信服务（`RESEND_API_KEY`，见 `docs/ops/deals-and-notices.md`）以后，四分钟没人回还会发一封邮件
2. 点开客人，直接写中文，点“翻成西语”，看过再点“发送”；西语可以改。译文里的数字和你写的对不上时会用红字提醒
3. “订单回复”是按订单算好的回复，“常用语”是每天都要说的话，“发商品”会带上今天的价格和链接
4. 每句回复下面写着客人看到了没有。客人不在网站上时，用黄色框里的按钮发短信或 WhatsApp，请他点链接回来
5. 不需要回的点“不用回”，说完了点“结束”；客人再写信，会自己回到“进行中”
6. 右边（手机上点右上角的小人）可以记名字、城市和备注，备注只有我们看得到。客人要求删除聊天时，点最下面的“删除对话”
7. 客人点现成的问题（有没有现货、运费多少、找不到货）时，网页当场先回一句：商品页上的价格和起订量，或者运费，再问他要几件、邮编多少。客人自己打字问价格、现货、一整箱或者运费，还有只说一句“你好”的，也一样。问折扣和优惠的，网页请他到 WhatsApp 上问，号码点一下就打开。运费说的是每个包裹 220 到 300 比索，最重 25 公斤，按实际费用付。问颜色尺码、付款、发票和订单的，网页不插话；你回过一句、他下了单或者发来照片以后，网页也不再自动回。对话里会写“网页已经自动回了他”和说了什么。有没有现货还是要你确认

在订单里点“在网站上回复他”，会打开这个订单的对话；客人还没来写过信也可以先写好，他再打开批发页面就会看到。

#### 批发商品
- **上新**：拍照，用中文说是什么，点“让 AI 写西语”，填价格、件数、仓库编号。分类会自动识别，不对就点开改
- **批量导入**：选供应商清单的文件夹（一张 .csv 商品表，加上 `图片` 文件夹），一次十万款也可以。先看清单：新的有几款、哪些已经有、哪些数据有问题、哪些仓库，再点导入
  - 没有图片文件夹也可以：商品表里有“图片网址”一列时，点“只选几个文件”直接选 .csv（或装着 .csv 的 .zip，可以一次选几份），服务器自己去友购取图。“图片清理”一列写明要从图上去掉什么（供应商 logo、货号、中文），怎么写见 `api/_lib/services/wholesalePictures.ts`
  - 完成前不要关页面，电脑不要合上。中断了再选一次同样的文件夹，会接着导入，不会重复
  - 清单里“上架前要先定”有内容的商品，导入后先藏着，不删除
  - 目录里已经有的默认不动。打开“已经有的也更新”，名称、价格、包装和分类才按表里的改；编号、有没有货、手动改过的分类不变
  - 选的是一个仓库的完整清单时，可以把清单里没有的商品标成缺货
  - 表头认哪些名字，见 `src/admin/utils/wholesaleColumns.json`
- **要先定的**：点上面的“要先定的”，每款下面写着原因。能卖就“都可以卖，显示出来”，不卖就“都不卖，继续藏着”，也可以点开一款一款定
- **一次改很多款**：先用分类、仓库、“缺货”或搜索筛选，再点“都显示、都藏起来、都有货、都缺货、改分类、按进价定价”。改的是筛选出来的全部，不只是这一页
- **按进价定价**：卖价 = 进价 ÷ 一个数，往上取整到整比索。0.88 就是留 12%。会先告诉你要改几款
- 仓库编号要填对：运费按仓库算，每个仓库至少一个包裹

#### 批发推广
- **发帖子**：选“给一类店的进货清单”“一个分类”或“一件商品”，选发到哪里，给这次推广起个名字（比如小组名），复制文案和图片
- **客户从哪来**：最近 90 天的订单按来源汇总，看哪条帖子带来了付款的客户
- **自动同步到其他平台**：把地址交给 Pinterest、Meta 等平台，以后它们自己来取新品和价格。账号要自己开。品牌、卡通和这些平台不许卖的商品不会送过去
- **网站认领代码**：平台给的 `<meta …>` 整行粘贴到这里保存，一小时内生效

#### 批发订单
客户点“用 WhatsApp 下单”，先留下自己的 WhatsApp 号码，再跳到 WhatsApp，这时就自动多一条。号码记在“客户”那一栏：客户没把消息发出来，也能点“打开对话回复”直接找他（12/30 以前的订单没有号码）。点开后从上往下做：

1. 把采购单发给供应商，问有没有货。没有的关掉“有货”，总价会自动去掉它，目录里也同时标成缺货。要换、要加、要改数量或价格，点“改数量、价格，加减商品”
2. 填运费（会按包裹数提示一般是多少）、优惠；客户要发票就打开，另加 16% IVA
3. 复制回复发给客户，点“货和运费都确认了”
4. 收到钱点“记一笔收款”，可以分几次。收齐后自动变成待发货，写明最晚哪天发出（付款后 3 天内）
5. 每个仓库买好了就打开开关，填快递公司和单号，点“已经全部发货”，再把单号发给客户
6. 少货、破损、发错，在“售后”里点“记一条”：补发、退款，或下次下单抵扣
7. 客户都收到了，点“客户都收到了”

#### 批发分销
有账号的人在 `descu.ai/mayoreo/socios` 登记，拿到自己的链接。客户从链接进来下单，商品金额的 2% 归他。客户收到货、没有未解决的售后，佣金进入“可以结算”，每两周一次：先自己转账，再点“我已经转账，记下来”。网站只记账，不转钱，不存银行账号。

### 用户管理

访问路径: `/admin/users`

#### 可用操作
1. **查看用户列表**: 浏览所有用户
2. **搜索用户**: 按姓名、邮箱搜索
3. **查看用户详情**: 查看用户资料、发布的商品、参与的对话
4. **认证用户**: 设置或取消用户认证标记
5. **删除用户**: 软删除或硬删除用户及其所有数据

#### API示例

```typescript
// 获取用户列表
const result = await adminApi.getUsers({
  page: 1,
  limit: 20,
  search: 'john'
});

// 认证用户
await adminApi.updateUserVerification(userId, true);

// 删除用户（软删除）
await adminApi.deleteUser(userId, false);
```

### 消息监控

访问路径: `/admin/messages`

#### 可用操作
1. **查看对话列表**: 浏览所有用户对话
2. **查看对话详情**: 查看完整的聊天记录
3. **删除对话**: 删除整个对话
4. **删除消息**: 删除特定消息
5. **标记违规**: 标记违规消息并记录原因

#### API示例

```typescript
// 获取对话列表
const result = await adminApi.getConversations({
  page: 1,
  limit: 20,
  product_id: 'xxx'
});

// 标记违规消息
await adminApi.flagMessage(messageId, true, '包含违规内容');
```

---

## API接口

### 认证

所有管理API都需要在请求头中包含认证Token：

```
Authorization: Bearer <supabase_access_token>
```

### 端点列表

#### 仪表板
- `GET /api/admin/dashboard/stats` - 获取统计数据
- `GET /api/admin/auth/me` - 获取当前管理员信息
- `GET /api/admin/logs` - 获取操作日志

#### 商品管理
- `GET /api/admin/products` - 获取商品列表
- `GET /api/admin/products/:id` - 获取商品详情
- `PUT /api/admin/products/:id` - 更新商品
- `DELETE /api/admin/products/:id` - 删除商品
- `POST /api/admin/products/:id/restore` - 恢复商品
- `PATCH /api/admin/products/:id/status` - 更新状态
- `PATCH /api/admin/products/:id/promote` - 设置推广
- `POST /api/admin/products/batch` - 批量操作

#### 用户管理
- `GET /api/admin/users` - 获取用户列表
- `GET /api/admin/users/:id` - 获取用户详情
- `PATCH /api/admin/users/:id/verify` - 认证用户
- `DELETE /api/admin/users/:id` - 删除用户

#### 消息管理
- `GET /api/admin/conversations` - 获取对话列表
- `GET /api/admin/conversations/:id` - 获取对话详情
- `DELETE /api/admin/conversations/:id` - 删除对话
- `DELETE /api/admin/messages/:id` - 删除消息
- `PATCH /api/admin/messages/:id/flag` - 标记消息

---

## 常见问题

### Q: 登录后显示"权限不足"？
A: 请确保您的用户账号已在Supabase中设置为管理员角色。参考[管理员账号设置](#管理员账号设置)部分。

### Q: API返回401错误？
A: 这通常表示认证Token已过期或无效。请重新登录。

### Q: 如何恢复已删除的商品？
A: 已删除的商品使用软删除机制。使用 `POST /api/admin/products/:id/restore` 接口可以恢复。

### Q: 数据统计不准确？
A: 请确保已正确运行数据库迁移脚本，并检查统计视图是否创建成功。

### Q: 如何添加新的管理员权限？
A: 在用户的`user_metadata`中的`permissions`数组添加相应权限即可。

---

## 安全建议

1. **定期更换管理员密码**: 建议每3个月更换一次
2. **限制管理员数量**: 只授予必要人员管理员权限
3. **定期检查操作日志**: 通过`admin_logs`表查看所有管理操作
4. **使用强密码**: 确保管理员账号使用强密码
5. **启用2FA**: 在Supabase中为管理员账号启用两步验证

---

## 更新日志

### v1.0.0 (2024-01-14)
- ✅ 初始版本发布
- ✅ 仪表板功能
- ✅ 商品管理功能
- ✅ 用户管理功能
- ✅ 消息监控功能
- ✅ 操作日志功能

---

## 技术支持

如有问题，请联系技术支持或查看项目文档。

**文档更新时间**: 2024-01-14
