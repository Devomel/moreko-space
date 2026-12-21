// Cloudflare Pages Function: POST /api/order
// Перевіряє замовлення за цінами з /products.json (не довіряє браузеру) і передає лід:
//   1) у Google Таблицю лідів (Apps Script apps-script/leads.gs), яка дописує рядок і пересилає його в Telegram;
//   2) якщо таблиця недоступна або не налаштована — напряму в Telegram (резервний канал).
// Змінні середовища в Cloudflare Pages → Settings → Variables and Secrets:
//   LEADS_WEBHOOK_URL  — URL вебзастосунку Apps Script (…/exec)
//   LEADS_SECRET       — секрет із меню таблиці «Ліди → Показати секрет» (як Secret)
//   TELEGRAM_BOT_TOKEN — токен бота (як Secret), для резервного каналу
//   TELEGRAM_CHAT_ID   — id чату для резервного каналу

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

const clean = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const html = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Некоректний запит' }, 400); }

  // Пастка для ботів: справжні люди це поле не бачать
  if (body.website) return json({ ok: true, orderId: '0' });

  const quick = body.quick === true; // «Покупка в один клік»: лише ім'я та телефон
  const lead = {
    name: clean(body.name, 100),
    phone: clean(body.phone, 20),
    email: clean(body.email, 100),
    city: quick ? '' : clean(body.city, 120),
    delivery: quick ? '' : clean(body.delivery, 100),
    address: quick ? '' : clean(body.address, 200),
    payment: quick ? '' : clean(body.payment, 100),
    comment: clean(body.comment, 1000),
  };
  if (!lead.name || (!quick && (!lead.city || !lead.address))) return json({ ok: false, error: 'Заповніть обов\'язкові поля' }, 400);
  if (!/^\+?[\d\s()-]{9,20}$/.test(lead.phone)) return json({ ok: false, error: 'Перевірте номер телефону' }, 400);
  if (!body.agree) return json({ ok: false, error: 'Потрібна згода з умовами оферти' }, 400);
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50)
    return json({ ok: false, error: 'Кошик порожній' }, 400);

  const productsRes = await env.ASSETS.fetch(new URL('/products.json', request.url));
  const products = Object.fromEntries((await productsRes.json()).map((p) => [p.id, p]));

  lead.items = [];
  lead.total = 0;
  for (const it of body.items) {
    const p = products[it.id];
    const qty = Math.max(1, Math.min(99, parseInt(it.qty, 10) || 1));
    if (!p || !p.available) return json({ ok: false, error: `Товар більше недоступний: ${clean(it.id, 80)}` }, 409);
    // Колір має бути з переліку товару; якщо не вказано, менеджер уточнить
    const colors = (p.colors || []).map((c) => c.name);
    const color = clean(it.color, 40);
    if (color && !colors.includes(color)) return json({ ok: false, error: `Колір «${color}» для «${p.name}» недоступний` }, 409);
    const colorNote = color ? ` (колір: ${color})` : colors.length ? ' (колір не вказано)' : '';
    lead.items.push({ id: p.id, name: p.name + colorNote, color, qty, price: p.price, sum: p.price * qty });
    lead.total += p.price * qty;
  }
  lead.orderId = new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  // Замовлення з російської версії сайту (/ru/) позначаємо, щоб менеджер говорив з клієнтом російською
  lead.type = (quick ? 'В один клік' : 'Кошик') + (body.lang === 'ru' ? ' (RU)' : '');

  // 1) Таблиця лідів (вона ж пересилає в Telegram)
  if (env.LEADS_WEBHOOK_URL && env.LEADS_SECRET) {
    try {
      const res = await fetch(env.LEADS_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ secret: env.LEADS_SECRET, lead }),
        redirect: 'follow', // Apps Script відповідає через редирект на googleusercontent.com
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        // Рядок у таблиці є. Якщо Telegram у скрипта не спрацював, дублюємо напряму, щоб менеджер не пропустив лід.
        if (data.telegram === false) await sendTelegram(env, lead, 'Таблиця записала лід, але не змогла надіслати його в Telegram');
        return json({ ok: true, orderId: lead.orderId });
      }
      console.error('Leads webhook error', res.status, JSON.stringify(data));
    } catch (e) {
      console.error('Leads webhook failed', e);
    }
  }

  // 2) Резервний канал: напряму в Telegram
  const note = env.LEADS_WEBHOOK_URL ? 'Надіслано напряму: таблиця лідів не відповіла, лід НЕ записано в таблицю' : '';
  if (await sendTelegram(env, lead, note)) return json({ ok: true, orderId: lead.orderId });

  console.error('Лід не доставлено нікуди', JSON.stringify(lead));
  return json({ ok: false, error: 'Не вдалося передати замовлення' }, 502);
}

async function sendTelegram(env, lead, note = '') {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return false;
  const quick = lead.type.startsWith('В один клік');
  const text = [
    `<b>${quick ? '⚡ Покупка в один клік' : '🛒 Нове замовлення'} ${lead.orderId}</b>${lead.type.endsWith('(RU)') ? ' · RU' : ''}`,
    '',
    ...lead.items.map((i) => `• ${html(i.name)} × ${i.qty} = ${i.sum} грн`),
    `<b>Разом: ${lead.total} грн</b>`,
    '',
    `👤 ${html(lead.name)}`,
    `📞 ${html(lead.phone)}`,
    lead.email ? `✉️ ${html(lead.email)}` : null,
    quick ? '☎️ Передзвоніть, щоб уточнити доставку й оплату' : `🚚 ${html(lead.delivery)}: ${html(lead.city)}, ${html(lead.address)}`,
    quick ? null : `💳 ${html(lead.payment)}`,
    lead.comment ? `💬 ${html(lead.comment)}` : null,
    note ? `\n<i>${html(note)}</i>` : null,
  ].filter((x) => x !== null).join('\n');

  try {
    const tg = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: 'HTML', disable_web_page_preview: true }),
    });
    if (!tg.ok) console.error('Telegram error', tg.status, await tg.text());
    return tg.ok;
  } catch (e) {
    console.error('Telegram failed', e);
    return false;
  }
}

export const onRequest = () => json({ ok: false, error: 'Method not allowed' }, 405);
