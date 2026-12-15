// Cloudflare Pages Function: POST /api/order
// Перевіряє замовлення за цінами з /products.json (не довіряє браузеру) і надсилає його в Telegram.
// Змінні середовища в Cloudflare Pages → Settings → Variables and Secrets:
//   TELEGRAM_BOT_TOKEN — токен бота від @BotFather (як Secret)
//   TELEGRAM_CHAT_ID   — id чату/групи, куди падають замовлення

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

const clean = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const html = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Некоректний запит' }, 400); }

  // Пастка для ботів: справжні люди це поле не бачать
  if (body.website) return json({ ok: true, orderId: '0' });

  const order = {
    name: clean(body.name, 100),
    phone: clean(body.phone, 20),
    email: clean(body.email, 100),
    city: clean(body.city, 120),
    delivery: clean(body.delivery, 100),
    address: clean(body.address, 200),
    payment: clean(body.payment, 100),
    comment: clean(body.comment, 1000),
  };
  // quick: «Покупка в один клік», лише ім'я та телефон
  const quick = body.quick === true;
  if (!order.name || (!quick && (!order.city || !order.address))) return json({ ok: false, error: 'Заповніть обов\'язкові поля' }, 400);
  if (!/^\+?[\d\s()-]{9,20}$/.test(order.phone)) return json({ ok: false, error: 'Перевірте номер телефону' }, 400);
  if (!body.agree) return json({ ok: false, error: 'Потрібна згода з умовами оферти' }, 400);
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50)
    return json({ ok: false, error: 'Кошик порожній' }, 400);

  const productsRes = await env.ASSETS.fetch(new URL('/products.json', request.url));
  const products = Object.fromEntries((await productsRes.json()).map((p) => [p.id, p]));

  const lines = [];
  let total = 0;
  for (const it of body.items) {
    const p = products[it.id];
    const qty = Math.max(1, Math.min(99, parseInt(it.qty, 10) || 1));
    if (!p || !p.available) return json({ ok: false, error: `Товар більше недоступний: ${clean(it.id, 80)}` }, 409);
    // Колір має бути з переліку товару; якщо не вказано, менеджер уточнить
    const colors = (p.colors || []).map((c) => c.name);
    const color = clean(it.color, 40);
    if (color && !colors.includes(color)) return json({ ok: false, error: `Колір «${color}» для «${p.name}» недоступний` }, 409);
    const colorNote = color ? ` (колір: ${html(color)})` : colors.length ? ' (колір не вказано)' : '';
    total += p.price * qty;
    lines.push(`• ${html(p.name)}${colorNote} × ${qty} = ${p.price * qty} грн`);
  }

  const orderId = new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();

  const text = [
    `<b>${quick ? '⚡ Покупка в один клік' : '🛒 Нове замовлення'} ${orderId}</b>`,
    '',
    ...lines,
    `<b>Разом: ${total} грн</b>`,
    '',
    `👤 ${html(order.name)}`,
    `📞 ${html(order.phone)}`,
    order.email ? `✉️ ${html(order.email)}` : null,
    quick ? '☎️ Передзвоніть, щоб уточнити доставку й оплату' : `🚚 ${html(order.delivery)}: ${html(order.city)}, ${html(order.address)}`,
    quick ? null : `💳 ${html(order.payment)}`,
    order.comment ? `💬 ${html(order.comment)}` : null,
  ].filter((x) => x !== null).join('\n');

  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    console.error('TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID не налаштовані', text);
    return json({ ok: false, error: 'Прийом замовлень тимчасово не налаштовано' }, 503);
  }

  const tg = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: 'HTML', disable_web_page_preview: true }),
  });
  if (!tg.ok) {
    console.error('Telegram error', tg.status, await tg.text());
    return json({ ok: false, error: 'Не вдалося передати замовлення' }, 502);
  }

  return json({ ok: true, orderId });
}

export const onRequest = () => json({ ok: false, error: 'Method not allowed' }, 405);
