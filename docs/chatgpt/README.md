# DESCU 接入 ChatGPT：交接说明

给负责最终上架的 Codex。核对日期：2026-12-22。

**现在的状态：** 插件 1.1.0 的代码、接口、页面、文案、测试案例和演示视频都已上线，可以上传。
还差三件只能在 OpenAI 账号里做的事：验证开发者身份、验证域名、在 ChatGPT 里把 8 个案例跑一遍（建议同时录屏）。

| | |
| --- | --- |
| 仓库 | https://github.com/siyutech2024-cmd/DESCU （公开） |
| 分支 | `main`，合并后 Vercel 自动上线 |
| 插件功能提交 | `0920f782c5c81aecf30c0aad0ad1fe46b32f0075`，之后只改了文档、视频和清单里的国家设置。以 `main` 最新提交为准 |
| 线上版本 | `https://descu.ai/api/health` 的 `version` 是正在运行的提交号 |
| 正式网站 | https://descu.ai |
| 接口地址 | https://descu.ai/api |
| ChatGPT 接口 | https://descu.ai/api/chatgpt/mcp （无需登录，只读） |
| 插件目录 | `plugins/descu`，版本 1.1.0 |
| 客服邮箱 | siyutech2024@gmail.com |

## 文件在哪里

| 要的资料 | 位置 |
| --- | --- |
| 功能清单、地址 | [1-PROJECT.md](1-PROJECT.md) |
| 接口说明、JSON 示例、权限、测试结果、批发评估 | [2-MCP.md](2-MCP.md) |
| 中英西介绍、5 + 3 个案例、合规检查、录屏脚本 | [3-LISTING.md](3-LISTING.md) |
| 更新日志 | [../../CHANGELOG.md](../../CHANGELOG.md) |
| 数据库结构和新增字段 | [../setup/DATABASE_SCHEMA.md](../setup/DATABASE_SCHEMA.md) |
| 清单、接口配置、skill、Logo | `plugins/descu/.codex-plugin/plugin.json`、`.mcp.json`、`skills/find-and-compare/SKILL.md`、`assets/logo.png` |
| 打包和检查 | `scripts/package-descu-plugin.py` |
| 演示视频 | https://descu.ai/plugin/walkthrough.mp4 |
| 隐私、条款、客服 | https://descu.ai/plugin/privacy.html 、`terms.html` 、`support.html` |

## 上架步骤

标“账号”的步骤要由 OpenAI 账号的所有者完成，或者当面同意后再做。

1. **更新代码并检查。**
   ```bash
   git checkout main && git pull
   npm ci && npm test
   python3 scripts/package-descu-plugin.py --check
   ```
2. **账号：准备身份。** 在 platform.openai.com 完成个人或公司身份验证。提交的人需要是组织所有者，或者有 Apps Management 的写权限。项目不能开启欧盟数据驻留。商店里显示的开发者名称就是这个验证过的名称。
3. **打包。** `python3 scripts/package-descu-plugin.py descu-plugin.zip`。脚本会先核对官方限制，不通过就不出包。
4. **账号：上传。** platform.openai.com/plugins → 上传新插件 → 选择已验证的身份 → 上传 ZIP，等 Metadata & Skills 检查结束（skill 扫描最长约 2 小时）。
5. **验证域名。** 在 MCPs 一步拿到验证码，只写验证码，不要换行：
   ```bash
   printf '%s' '这里换成验证码' > public/.well-known/openai-apps-challenge
   git commit -am "OpenAI domain check" && git push origin main
   ```
   等 Vercel 上线后打开 https://descu.ai/.well-known/openai-apps-challenge 确认，再点验证。这个文件已经能以纯文本访问，现在里面是占位文字。
6. **扫描工具。** 应当正好看到两个：`search_listings`、`get_listing`，都是只读。
7. **账号：在 ChatGPT 里跑完 8 个案例。** 官方要求提交前每个案例都实测过。打开开发者模式，按 [3-LISTING.md](3-LISTING.md) 的脚本在网页和手机上各走一遍，同时录屏。现有视频是真实接口、真实数据，但画面是自己画的，不是 ChatGPT 界面，片头也写明了。录好后替换 `public/plugin/walkthrough.mp4`，网址不变就不用重新打包。
8. **账号：检查并提交。** 核对 Review details，勾选声明，提交审核。提交前请先得到 DESCU 负责人的明确同意。
9. **账号：发布。** 审核通过后点 Publish。

## 改动时要守住的几条

- 接口地址不能变，两个工具的名称和已有参数不能删改。新增内容可以，删改会让已审核的版本失效。
- 审核期间不要设置 `MCP_WHOLESALE`，见 [2-MCP.md](2-MCP.md) 的批发部分。
- 第一版只有搜索、比较和选购建议。**不加**发消息、下单、付款、发布商品的工具，也不自动给客户或卖家发消息。
- 没上线的功能不写进介绍。打包脚本发现“批发 / mayoreo / wholesale”会报错。
- Logo 用原来的 `public/logo-512.png`，打包脚本会逐字节核对。
- 介绍里不写价格优惠、促销，不和别的产品比较。
- 压缩包里不放密钥、测试账号或给审核员的说明；这些只在 OpenAI 的页面里填写。
- 数据库只加不改，已有数据一律不动。
- 改了文案、skill 或图标，要把 `version` 加一，重新打包、重新送审。只改接口内部逻辑不用。

## 官方要求出处（2026-12-22 查阅）

- https://developers.openai.com/plugins/deploy/submission
- https://developers.openai.com/plugins/deploy/submission-errors
- https://developers.openai.com/plugins/plugin-guidelines
- https://developers.openai.com/plugins/deploy/app-review
- https://developers.openai.com/plugins/build/plugins
- https://developers.openai.com/plugins/build/mcp-server
