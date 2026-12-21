# لعبة XO أونلاين

لعبة XO مباشرة بين لاعبين مجهولين: مطابقة تلقائية، شات، أعلام دول، وزرا «تخطي القيم» و«ابحث عن لاعب».

## التشغيل على Cloudflare (الخطة المجانية)

- `worker.js` يخدم `index.html` على `/` وWebSocket على `/ws`.
- Durable Object واحد (`Lobby`) يدير الانتظار والمباريات والشات.
- تطوير محلي: `npm install` ثم `npm run dev`
- نشر: `npx wrangler login` مرة واحدة ثم `npm run deploy` — يظهر رابط `*.workers.dev` عام.

## التشغيل المحلي القديم (Node)

`npm start` ما زال يشغّل `server.js` (SSE) كما هو.
