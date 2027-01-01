import { COMPANY, COMPANY_ADDRESS } from '../../api/_lib/domain/company';
import type { Language } from '@/types';
import type { TextPage } from './textPage';

/** /privacy-policy */
export const PRIVACY: Record<Language, TextPage> = {
    es: {
        title: 'Aviso de privacidad',
        desc: 'Qué datos guarda DESCU, para qué los usa, con quién los comparte y cómo verlos, corregirlos o borrarlos.',
        lastUpdated: 'Última actualización: 1 de enero de 2027',
        back: 'Volver',
        sections: [
            {
                title: '1. Información que recopilamos',
                content: `DESCU ("nosotros") es operado por ${COMPANY.legalName} (RFC ${COMPANY.rfc}), con domicilio en ${COMPANY_ADDRESS}, responsable de tus datos personales, y respeta tu privacidad. Este aviso explica cómo recopilamos, usamos y protegemos tu información personal.

Recopilamos los siguientes tipos de información:
• **Información de la cuenta**: cuando te registras, recopilamos tu nombre, correo electrónico y datos de perfil.
• **Ubicación**: tu conexión nos dice en qué ciudad estás; con eso mostramos distancias aproximadas. Para medirlas desde donde estás o acordar un punto de encuentro, pedimos acceso a tu ubicación; puedes decir que no y escribir la zona. La zona elegida se guarda en tu dispositivo, no exacta.
• **Cámara y fotos**: cuando publicas un artículo, pedimos acceso a tu cámara y a tus fotos para tomar o subir imágenes.
• **Voz**: si tocas el micrófono para buscar o dictar, el servicio de voz de tu teléfono o navegador convierte lo que dices en texto. Nosotros solo recibimos el texto, nunca el audio.
• **Mensajes**: guardamos los mensajes y las fotos que envías en el chat, y qué chats ocultaste. Si eliminas un chat, desaparece solo de tu lado; la otra persona lo conserva.
• **Problemas con un pedido**: si reportas un problema guardamos lo que escribes y tus fotos. Para resolverlo, nuestro equipo puede leer el chat de ese trato.
• **Avisos**: si los activas, guardamos la dirección que tu navegador o tu teléfono nos da para recibirlos; los entrega el servicio de tu navegador o teléfono (Google, Apple, Mozilla o Microsoft). También te escribimos por correo sobre pagos, pedidos y mensajes que no has leído. Los apagas en tu perfil o con el enlace al final de cada correo. El registro de lo que enviamos se borra a los 60 días.
• **Búsquedas publicadas**: si publicas lo que quieres comprar, otras personas ven el artículo, tu presupuesto, tu ciudad y la fecha, nunca tu nombre ni tu contacto. Si no tienes cuenta, el WhatsApp o correo que dejas sirve solo para avisarte; lo borramos a más tardar 30 días después de que la búsqueda termina o la quitas.
• **Pedidos de mayoreo**: cuando pides por WhatsApp guardamos la lista, el tipo de tienda, la ciudad que elegiste y el número de WhatsApp que nos dejas, para preparar tu pedido y contestarte aunque tu mensaje no nos llegue, y de qué publicación, sitio o distribuidor llegaste. Lo que escribes en WhatsApp llega a nuestro equipo de ventas; tu nombre, teléfono y dirección de entrega los anotamos en tu pedido para enviarlo y atenderte después.
• **Chat de mayoreo**: si nos escribes desde las páginas de mayoreo guardamos tus mensajes y fotos (sin el lugar donde se tomaron), tus pedidos, el WhatsApp o correo que nos dejas y, si activas los avisos, la dirección que da tu navegador para recibirlos. No necesitas cuenta: tu navegador guarda la clave que abre tu conversación. Un servicio de inteligencia artificial traduce los mensajes para nuestro equipo. Para borrar la conversación, escríbenos a ventas@descu.ai.
• **Distribuidores de mayoreo**: si te registras como distribuidor guardamos tu nombre, WhatsApp, ciudad y las comisiones de tus pedidos, para pagarte. Ves el valor de cada pedido, no los datos del cliente. Se borra junto con tu cuenta.
• **Compras y ventas**: guardamos tus pedidos y, si hay envío, el nombre, teléfono y dirección de entrega; los ve quien te vende, para mandarte el paquete. Los pagos con tarjeta los procesa Stripe: nosotros no vemos ni guardamos el número de tu tarjeta.
• **Datos bancarios**: si vendes y cobras en línea, guardamos la cuenta donde quieres recibir tu dinero.
• **Identificación**: si pides la verificación, revisamos las fotos de tu identificación y una selfie, y las borramos 30 días después.
• **Datos de uso**: medimos con Google Analytics cómo se usan nuestros servicios. Además llevamos nuestra propia cuenta de lo que se busca, los productos que se ven y se abren, los botones que se tocan y lo que se agrega o se pide, para ordenar mejor los productos. Va con un número al azar que crea tu navegador, el tipo de equipo, el idioma, el sitio del que vienes y la ciudad aproximada; sin tu nombre, tu cuenta ni tu dirección IP. El detalle se borra a los 180 días. Si tu navegador envía la señal Global Privacy Control, ese número cambia en cada visita.`
            },
            {
                title: '2. Para qué usamos la información',
                content: `Usamos la información que recopilamos para:
• Ofrecer, mantener y mejorar nuestros servicios
• Procesar transacciones y enviar los avisos relacionados
• Enviarte avisos técnicos y mensajes de soporte
• Responder a tus comentarios y preguntas
• Proteger a los usuarios y prevenir fraudes
• Personalizar y mejorar tu experiencia`
            },
            {
                title: '3. Con quién la compartimos',
                content: `No vendemos tu información personal. Solo la compartimos en estos casos:
• **Con otros usuarios**: cuando publicas artículos, otras personas pueden ver tu perfil público.
• **Proveedores de servicios**: trabajamos con terceros que nos ayudan a operar (como procesamiento de pagos, almacenamiento en la nube, envío de correos y avisos, e inteligencia artificial para escribir anuncios, calcular precios de segunda mano y, si activas el asistente, contestar mensajes).
• **Requisitos legales**: podemos revelar información si la ley lo exige o para proteger nuestros derechos.`
            },
            {
                title: '4. Seguridad de los datos',
                content: `Aplicamos medidas técnicas y organizativas razonables para proteger tu información personal:
• Cifrado SSL/TLS en la transmisión de datos
• Almacenamiento seguro de la información sensible
• Acceso restringido a la información personal
• Revisión y actualización periódica de las prácticas de seguridad`
            },
            {
                title: '5. Tus derechos',
                content: `Tienes derecho a:
• Consultar y actualizar tu información personal
• Eliminar tu cuenta y los datos asociados
• Dejar de recibir comunicaciones de marketing
• Solicitar una copia de tus datos

Puedes eliminar tu cuenta cuando quieras en [descu.ai/eliminar-cuenta](/eliminar-cuenta) o desde tu perfil. Se borran tu perfil, tus anuncios, direcciones, datos bancarios, favoritos y fotos de identificación. Conservamos el registro de tus compras y ventas el tiempo que piden las leyes fiscales (cinco años en México), y los mensajes que ya enviaste quedan en el chat de la otra persona, sin tu nombre.

Para los demás derechos, escríbenos al correo de abajo.`
            },
            {
                title: '6. Cookies y seguimiento',
                content: `Usamos cookies y tecnologías similares para:
• Mantener tu sesión iniciada
• Recordar tus preferencias
• Analizar el uso para mejorar nuestros servicios
• Ofrecer una experiencia personalizada

Puedes controlar las cookies desde los ajustes de tu navegador.`
            },
            {
                title: '7. Privacidad de los menores',
                content: `Nuestros servicios no están dirigidos a menores de 13 años. No recopilamos a sabiendas información personal de menores de 13 años. Si descubrimos que lo hemos hecho, la eliminaremos de inmediato.`
            },
            {
                title: '8. Cambios a este aviso',
                content: `Podemos actualizar este aviso de privacidad. Publicaremos los cambios en esta página y te avisaremos si son importantes. Seguir usando nuestros servicios significa que aceptas el aviso actualizado.`
            },
            {
                title: '9. Contacto',
                content: `Si tienes preguntas sobre este aviso de privacidad, escríbenos:
• Correo: ventas@descu.ai`
            }
        ]
    },
    en: {
        title: 'Privacy Policy',
        desc: 'What data DESCU keeps, what it is used for, who it is shared with, and how to see, correct or delete it.',
        lastUpdated: 'Last Updated: January 1, 2027',
        back: 'Back',
        sections: [
            {
                title: '1. Information We Collect',
                content: `DESCU ("we", "us", or "our") is operated by ${COMPANY.legalName} (RFC ${COMPANY.rfc}), at ${COMPANY_ADDRESS}, which is responsible for your personal data, and respects your privacy. This Privacy Policy explains how we collect, use, and protect your personal information.

We collect the following types of information:
• **Account Information**: When you register, we collect your name, email address, and profile information.
• **Location Information**: Your connection tells us which city you are in; we use it to show approximate distances. To measure them from where you are or agree on a meeting point, we request access to your location; you can refuse and type the area instead. The chosen area is kept on your device, not exactly.
• **Camera and Photos**: When you post products, we request access to your camera and photo library to take or upload product images.
• **Voice**: If you tap the microphone to search or dictate, your phone's or browser's speech service turns what you say into text. We only receive the text, never the audio.
• **Messages**: We store the messages and photos you send in the chat, and which chats you have hidden. If you delete a chat, it disappears only on your side; the other person keeps it.
• **Problems with an order**: If you report a problem, we store what you write and your photos. To settle it, our team can read the chat of that deal.
• **Notices**: If you turn them on, we store the address your browser or phone gives us to receive them; they are delivered by the service of your browser or phone (Google, Apple, Mozilla or Microsoft). We also write to you by e-mail about payments, orders and messages you have not read. Turn them off in your profile or with the link at the end of each e-mail. The record of what we sent is deleted after 60 days.
• **Posted requests**: when you post what you want to buy, others see the item, your budget, your city and the date, never your name or contact. Without an account, the WhatsApp number or e-mail you leave is used only to tell you; we delete it no later than 30 days after the request ends or you take it down.
• **Wholesale orders**: when you order on WhatsApp we keep the list, the kind of shop, the city you chose and the WhatsApp number you leave, to prepare your order and to answer you even if your message does not reach us, and which post, site or distributor brought you. What you write on WhatsApp reaches our sales team; we note your name, phone and delivery address with your order, to ship it and to help you afterwards.
• **Wholesale chat**: when you write to us from the wholesale pages we keep your messages and photos (without the place where they were taken), your orders, the WhatsApp number or e-mail you leave and, if you turn on notices, the address your browser gives to receive them. You need no account: your browser keeps the key that opens your conversation. An artificial intelligence service translates the messages for our team. To have the conversation deleted, write to ventas@descu.ai.
• **Wholesale distributors**: when you register as a distributor we keep your name, WhatsApp number, city and the commissions of your orders, to pay you. You see the amount of each order, not who the customer is. It is deleted together with your account.
• **Purchases and Sales**: We store your orders and, for shipped items, the name, phone number and delivery address; the seller sees them, to send you the parcel. Card payments are processed by Stripe: we never see or store your card number.
• **Bank Details**: If you sell and get paid online, we store the account where you want to receive your money.
• **Identification**: If you ask to be verified, we review the photos of your ID and a selfie, and delete them 30 days later.
• **Usage Data**: We use Google Analytics to measure how our services are used. We also keep our own count of what is searched, which products are seen and opened, which buttons are pressed and what is added or ordered, to put products in a better order. It carries a random number your browser makes up, the kind of device, the language, the site you came from and the approximate city; not your name, your account or your IP address. The details are deleted after 180 days. If your browser sends the Global Privacy Control signal, that number changes with every visit.`
            },
            {
                title: '2. How We Use Information',
                content: `We use the information we collect to:
• Provide, maintain, and improve our services
• Process transactions and send related notifications
• Send you technical notices and support messages
• Respond to your comments and questions
• Protect user safety and prevent fraud
• Personalize and improve your experience`
            },
            {
                title: '3. Information Sharing',
                content: `We do not sell your personal information. We only share your information in the following circumstances:
• **With Other Users**: When you post products, other users can see your public profile information.
• **Service Providers**: We work with third parties who help us operate our services (such as payment processing, cloud storage, sending e-mails and notices, and artificial intelligence to write listings, estimate second-hand prices and, if you switch on the assistant, answer messages).
• **Legal Requirements**: We may disclose information if required by law or to protect our rights.`
            },
            {
                title: '4. Data Security',
                content: `We implement reasonable technical and organizational measures to protect your personal information:
• Use SSL/TLS encryption for data transmission
• Secure storage of sensitive information
• Restricted access to personal information
• Regular review and updating of security practices`
            },
            {
                title: '5. Your Rights',
                content: `You have the right to:
• Access and update your personal information
• Delete your account and associated data
• Opt out of marketing communications
• Request export of your data

You can delete your account at any time at [descu.ai/eliminar-cuenta](/eliminar-cuenta) or from your profile. This deletes your profile, listings, addresses, bank details, favorites and ID photos. We keep the record of your purchases and sales for as long as tax law requires (five years in Mexico), and the messages you already sent stay in the other person's chat without your name.

For the other rights, write to the address below.`
            },
            {
                title: '6. Cookies and Tracking',
                content: `We use cookies and similar technologies to:
• Keep you logged in
• Remember your preferences
• Analyze usage patterns to improve our services
• Provide personalized experience

You can control cookie usage through your browser settings.`
            },
            {
                title: '7. Children\'s Privacy',
                content: `Our services are not directed to children under 13. We do not knowingly collect personal information from children under 13. If we discover that we have collected such information, we will promptly delete it.`
            },
            {
                title: '8. Policy Updates',
                content: `We may update this Privacy Policy from time to time. Updated policies will be posted on this page, and we will notify you of significant changes. Continued use of our services constitutes acceptance of the updated policy.`
            },
            {
                title: '9. Contact Us',
                content: `If you have any questions about this Privacy Policy, please contact us:
• Email: ventas@descu.ai`
            }
        ]
    },
    zh: {
        title: '隐私政策',
        desc: 'DESCU 保存哪些资料、用来做什么、和谁共享，以及怎么查看、更正或删除。',
        lastUpdated: '最后更新：2027年1月1日',
        back: '返回',
        sections: [
            {
                title: '1. 信息收集',
                content: `DESCU（"我们"）由 ${COMPANY.legalName}（税号 RFC ${COMPANY.rfc}，地址 ${COMPANY_ADDRESS}）运营，该公司对您的个人信息负责。我们尊重您的隐私。本隐私政策说明我们如何收集、使用和保护您的个人信息。

我们收集以下类型的信息：
• **账户信息**：当您注册时，我们收集您的姓名、电子邮件地址和个人资料信息。
• **位置信息**：我们会根据您的网络判断您所在的城市，用来显示大致距离。要从您所在的位置计算距离或约定见面地点时，我们会请求访问您的位置；您可以拒绝，改为手动填写区域。选定的区域只在您的设备上保存大概位置。
• **相机和照片**：当您发布商品时，我们会请求访问您的相机和照片库以拍摄或上传商品图片。
• **语音**：当您点击麦克风搜索或口述时，由您手机或浏览器的语音服务把话转成文字。我们只收到文字，不会收到录音。
• **消息**：我们保存您在聊天中发送的消息和照片，以及您隐藏了哪些对话。您删除对话时，只会从您这边消失，对方会保留。
• **订单问题**：您反映问题时，我们会保存您写的内容和照片。为了核实，我们的团队可以查看这笔交易的聊天记录。
• **通知**：您开启通知后，我们会保存浏览器或手机提供的接收地址，由浏览器或手机厂商的服务（Google、Apple、Mozilla 或 Microsoft）送达。付款、订单和未读消息，我们也会发邮件告诉您。您可以在个人主页里关闭，或点每封邮件末尾的链接。发送记录在 60 天后删除。
• **公开的求购**：您发布想买的东西时，别人能看到物品、预算、城市和日期，看不到您的姓名和联系方式。没有账号时，您留下的 WhatsApp 或邮箱只用来通知您，求购结束或撤下后最多 30 天删除。
• **批发订单**：您用 WhatsApp 下单时，我们会保存清单、店铺类型、您选择的城市和您留下的 WhatsApp 号码，用来备货，没收到您的消息时也能联系您；还有您是从哪条推广、哪个网站或哪位分销商来的。您在 WhatsApp 里写的内容由我们的销售人员接收；您的姓名、电话和收货地址会记在订单里，用来发货和售后。
• **批发客服聊天**：您在批发页面给我们写信时，我们会保存您的消息和照片（不含拍摄地点）、您的订单、您留下的 WhatsApp 号码或邮箱；如果您打开提醒，还有浏览器给出的通知地址。不需要注册账号，打开对话的钥匙存在您的浏览器里。消息会由人工智能服务翻译给我们的团队看。想删除对话，请写信到 ventas@descu.ai。
• **批发分销商**：您登记成为分销商时，我们会保存姓名、WhatsApp 号码、城市和订单佣金，用来给您结算。您能看到每个订单的金额，看不到客户资料。这些信息随账号一起删除。
• **买卖订单**：我们保存您的订单；需要邮寄时，还包括收件人姓名、电话和地址，卖家会看到这些信息，用来寄件。银行卡付款由 Stripe 处理，我们看不到也不保存您的卡号。
• **银行资料**：如果您在线收款，我们保存您用来收款的账户。
• **身份证件**：如果您申请实名认证，我们会审核证件照片和自拍，并在 30 天后删除。
• **使用数据**：我们用 Google Analytics 统计服务的使用情况。我们自己也会统计搜索了什么、看到和点开了哪些商品、按了哪些按钮、加入或订购了什么，用来改进商品的排序。这些记录只带有浏览器随机生成的编号、设备类型、语言、来源网站和大致城市，不含你的姓名、账号和 IP 地址。明细在 180 天后删除。如果你的浏览器发出 Global Privacy Control 信号，这个编号每次访问都会更换。`
            },
            {
                title: '2. 信息使用',
                content: `我们使用收集的信息用于：
• 提供、维护和改进我们的服务
• 处理交易和发送相关通知
• 向您发送技术通知和支持消息
• 响应您的评论和问题
• 保护用户安全并防止欺诈
• 个性化和改善您的体验`
            },
            {
                title: '3. 信息共享',
                content: `我们不会出售您的个人信息。我们仅在以下情况下共享您的信息：
• **与其他用户**：当您发布商品时，其他用户可以看到您的公开个人资料信息。
• **服务提供商**：我们与帮助我们运营服务的第三方合作（如支付处理、云存储、发送邮件和通知，以及用来撰写商品介绍、估算二手价格、并在您开启助理后回复消息的人工智能服务）。
• **法律要求**：如果法律要求或为保护我们的权利，我们可能会披露信息。`
            },
            {
                title: '4. 数据安全',
                content: `我们采取合理的技术和组织措施来保护您的个人信息：
• 使用SSL/TLS加密传输数据
• 安全存储敏感信息
• 限制对个人信息的访问
• 定期审查和更新安全实践`
            },
            {
                title: '5. 您的权利',
                content: `您有权：
• 访问和更新您的个人信息
• 删除您的账户和相关数据
• 选择退出营销通信
• 请求导出您的数据

您可以随时在 [descu.ai/eliminar-cuenta](/eliminar-cuenta) 或个人主页里注销账号。注销后会删除您的个人资料、商品、地址、银行资料、收藏和证件照片。买卖订单的记录按税法要求的期限保留（墨西哥为五年）；已经发出的消息留在对方的聊天里，但不再显示您的名字。

如需行使其他权利，请写信到下面的邮箱。`
            },
            {
                title: '6. Cookie 和跟踪',
                content: `我们使用Cookie和类似技术来：
• 保持您的登录状态
• 记住您的偏好设置
• 分析使用模式以改进服务
• 提供个性化体验

您可以通过浏览器设置控制Cookie的使用。`
            },
            {
                title: '7. 儿童隐私',
                content: `我们的服务不面向13岁以下的儿童。我们不会故意收集13岁以下儿童的个人信息。如果我们发现收集了此类信息，将立即删除。`
            },
            {
                title: '8. 政策更新',
                content: `我们可能会不时更新本隐私政策。更新后的政策将在本页面发布，并在重大变更时通知您。继续使用我们的服务即表示您接受更新后的政策。`
            },
            {
                title: '9. 联系我们',
                content: `如果您对本隐私政策有任何疑问，请联系我们：
• 电子邮件：ventas@descu.ai`
            }
        ]
    },
};
