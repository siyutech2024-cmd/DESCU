# 邮箱验证码登录

Facebook、Instagram、TikTok 里点开的网页，用的是它们自己的小浏览器，谷歌不允许在里面登录。网站已经做好两条路：

- 直接能用：登录窗口提示用手机浏览器打开，求购不用登录也能发。
- 接好发信邮箱之后：输入邮箱，收 6 位验证码，就地登录。

代码已经写好，只差发信邮箱。Supabase 自带的发信只能发给项目成员，每小时 2 封，不能给客人用。

## 要做的事

1. 选一家发信服务（Resend、Brevo、Postmark 等都可以），用 `descu.ai` 这个域名注册，把它给的几条 DNS 记录加到域名里。
   加的是新记录，网站原来的记录不要动。订单和消息的邮件通知只认 Resend（`docs/ops/deals-and-notices.md`），选 Resend 一次就能配好两样。
2. 把它接到 Supabase。
   - Resend 有现成的连接：在 Resend 的 Integrations 里选 Supabase 项目和域名，按提示确认。
   - 其他服务：Supabase → Authentication → Emails → SMTP Settings，打开 Enable custom SMTP，填它给的地址、端口、用户名和密码。
     发件人写 `DESCU <no-reply@descu.ai>` 这样的地址。
3. 改两个邮件模板：Authentication → Emails → Templates 里的 **Magic link or OTP** 和 **Confirm sign up**。
   第一次来的人收到第二个，来过的人收到第一个，两个都要有 `{{ .Token }}`，不要留链接。可以直接用：

   ```html
   <h2>Tu código de DESCU</h2>
   <p style="font-size:28px;letter-spacing:6px"><b>{{ .Token }}</b></p>
   <p>Escríbelo en DESCU para entrar. Vence en 1 hora. Si no lo pediste, ignora este correo.</p>
   ```

4. 接好后每小时默认最多发 30 封。人多了，在 Authentication → Rate Limits 里调高。
5. 用一个自己的、没注册过的邮箱试一次，再在后台“系统设置”里打开“邮箱验证码登录”。

密码和密钥只填在 Supabase 和发信服务里，不写进代码，也不发到聊天里。

开关是 `system_settings.email_login`，接口是 `GET /api/login-ways`，界面在 `src/features/auth/components/LoginModal.tsx`。

资料：<https://supabase.com/docs/guides/auth/auth-email-passwordless>、<https://supabase.com/docs/guides/auth/auth-smtp>
