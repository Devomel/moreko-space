// Cloudflare Pages Function: GET /api/np — пошук міст і відділень Нової пошти для форми замовлення.
//   /api/np?city=Дніп                     → [{ ref, name, area, type }]
//   /api/np?warehouses=<CityRef>&q=12     → [{ ref, number, name, kind }]
//   &lang=ru                              → назви російською (для /ru/ версії сайту)
// Ключ API не обов'язковий (ці методи працюють і без нього). Якщо є, задайте NOVA_POSHTA_API_KEY як Secret.
// Відповіді кешуються на краю Cloudflare: міста на добу, відділення на годину.

const NP_URL = 'https://api.novaposhta.ua/v2.0/json/';

const json = (data, status = 200, maxAge = 0) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
    },
  });

async function np(env, calledMethod, methodProperties) {
  const res = await fetch(NP_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ apiKey: env.NOVA_POSHTA_API_KEY || '', modelName: 'Address', calledMethod, methodProperties }),
  });
  if (!res.ok) throw new Error(`Nova Poshta HTTP ${res.status}`);
  const data = await res.json();
  if (!data.success) throw new Error((data.errors || []).join('; ') || 'Nova Poshta error');
  return data.data || [];
}

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);

export async function onRequestGet({ request, env, waitUntil }) {
  const url = new URL(request.url);
  const city = clean(url.searchParams.get('city'), 60);
  const cityRef = clean(url.searchParams.get('warehouses'), 40);
  const q = clean(url.searchParams.get('q'), 60);
  const ru = url.searchParams.get('lang') === 'ru';

  if (!city && !cityRef) return json({ ok: false, error: 'Вкажіть city або warehouses' }, 400);
  if (cityRef && !/^[0-9a-f-]{36}$/i.test(cityRef)) return json({ ok: false, error: 'Некоректний CityRef' }, 400);
  if (city && city.length < 2) return json({ ok: true, items: [] });

  // Кеш на краю: ключ — нормалізований запит
  const cacheKey = new Request(`${url.origin}/api/np?v=3${ru ? '&lang=ru' : ''}&${city ? `city=${encodeURIComponent(city.toLowerCase())}` : `warehouses=${cityRef}&q=${encodeURIComponent(q.toLowerCase())}`}`);
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  let response;
  try {
    if (city) {
      const data = await np(env, 'getCities', { FindByString: city, Limit: '20', Page: '1' });
      const items = data.map((c) => ({
        ref: c.Ref,
        name: (ru && c.DescriptionRu) || c.Description,
        area: (ru && c.AreaDescriptionRu) || c.AreaDescription || '',
        type: (ru && c.SettlementTypeDescriptionRu) || c.SettlementTypeDescription || '',
        _uk: c.Description || '',
        _ukType: c.SettlementTypeDescription || '',
      }));
      // Спершу точний збіг, потім міста, потім смт і села; великі міста не губляться серед сіл
      const lq = city.toLowerCase();
      const rank = (c) => (c.name.toLowerCase() === lq || c._uk.toLowerCase() === lq ? 0 : 4) + (c._ukType === 'місто' ? 0 : c._ukType.startsWith('селище') ? 1 : 2);
      items.sort((a, b) => rank(a) - rank(b));
      items.forEach((c) => { delete c._uk; delete c._ukType; });
      response = json({ ok: true, items }, 200, 86400);
    } else {
      // НП шукає фразу цілим рядком, тому запитуємо за найдовшим словом, а решту слів фільтруємо тут.
      // «№», «відділення», «поштомат» не передаємо: вони відсіюють те, що людина мала на увазі.
      const words = q.toLowerCase().replace(/№/g, ' ').split(/[\s,.]+/).filter(Boolean);
      const kindWord = words.find((w) => /^(пошт|почт)/.test(w)) ? 'postomat' : words.find((w) => /^(від|отд)/.test(w)) ? 'branch' : '';
      const terms = words.filter((w) => !/^(пошт|почт|відд|отд)/.test(w));
      const longest = [...terms].sort((a, b) => b.length - a.length)[0] || '';
      const data = await np(env, 'getWarehouses', { CityRef: cityRef, FindByString: longest, Limit: '200', Page: '1' });
      const num = terms.find((w) => /^\d+$/.test(w));
      const items = data
        .filter((w) => w.WarehouseStatus !== 'Closed')
        .filter((w) => !kindWord || (kindWord === 'postomat') === (w.CategoryOfWarehouse === 'Postomat'))
        // число шукаємо як окреме число: «1» знаходить №1 і «буд. 1», але не №11
        .filter((w) => {
          const text = `${w.Description} ${w.DescriptionRu || ''}`;
          return terms.every((t) => (/^\d+$/.test(t) ? new RegExp(`(^|\\D)${t}(\\D|$)`).test(text) : text.toLowerCase().includes(t)));
        })
        .sort((a, b) => (b.Number === num) - (a.Number === num))
        .slice(0, 50)
        .map((w) => ({
          ref: w.Ref,
          number: w.Number,
          name: (ru && w.DescriptionRu) || w.Description,
          kind: w.CategoryOfWarehouse === 'Postomat' ? 'postomat' : 'branch',
        }));
      response = json({ ok: true, items }, 200, 3600);
    }
  } catch (e) {
    console.error('np', e.message);
    return json({ ok: false, error: 'Сервіс Нової пошти тимчасово недоступний' }, 502);
  }
  waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

export const onRequest = () => json({ ok: false, error: 'Method not allowed' }, 405);
