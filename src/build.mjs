import { readFile, writeFile, mkdir, rm, cp, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProducts, slugify } from './products.mjs';
import { localizeImages } from './images.mjs';
import * as t from './templates.mjs';
import { LANGS, setLocale, L, u, missingStrings } from './i18n.mjs';

const ROOT = new URL('../', import.meta.url);
const rootDir = fileURLToPath(ROOT);
const DIST = path.join(rootDir, 'dist');
const sample = process.argv.includes('--sample');

const warnings = [];
const baseSite = JSON.parse(await readFile(new URL('content/site.json', ROOT), 'utf8'));
if (process.env.SITE_URL) baseSite.baseUrl = process.env.SITE_URL;
baseSite.baseUrl = baseSite.baseUrl.replace(/\/$/, '');
baseSite._buildId = Date.now().toString(36);
baseSite._phoneHref = String(baseSite.seller.phone).replace(/[^\d+]/g, '');

// Переклади: content/i18n/<мова>.json → { site: заміни для site.json, values: назви категорій і кольорів, ui: рядки інтерфейсу }
const i18n = { uk: { site: {}, values: {}, ui: {} } };
for (const l of LANGS.filter((l) => l !== 'uk')) {
  i18n[l] = JSON.parse(await readFile(new URL(`content/i18n/${l}.json`, ROOT), 'utf8'));
}

// Перевірка незаповнених реквізитів: для мерчанта вони обов'язкові.
(function findTodos(obj, prefix = '') {
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith('_')) continue;
    if (typeof v === 'string' && v.includes('TODO')) warnings.push(`content/site.json: ${prefix}${k} ще не заповнено`);
    else if (v && typeof v === 'object') findTodos(v, `${prefix}${k}.`);
  }
})(baseSite);
for (const k of ['legalName', 'taxId', 'legalAddress', 'actualAddress', 'iban', 'bank', 'phone', 'email']) {
  if (!String(baseSite.seller[k] || '').trim()) warnings.push(`content/site.json: seller.${k} порожнє (на сайті рядок прихований)`);
}

const { products: baseProducts, warnings: pw } = await loadProducts({ sample, root: ROOT });
warnings.push(...pw);

await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });
await cp(path.join(rootDir, 'static'), DIST, { recursive: true });
if (sample) await cp(path.join(rootDir, 'data', 'sample-img'), path.join(DIST, 'img', 'sample'), { recursive: true });

const imgOpts = { distDir: DIST, cacheDir: path.join(rootDir, '.cache', 'img'), staticDir: path.join(rootDir, 'static'), sample };
warnings.push(...(await localizeImages(baseProducts, imgOpts)));

// Фото сайту (банер, «Про нас», категорії) стискаються тим самим конвеєром
const siteImages = [
  ['home', baseSite.home, 'image'],
  ['about', baseSite.home.about, 'image'],
  ...Object.entries(baseSite.categories || {}).map(([name, c]) => [`cat-${name}`, c, 'image']),
].filter(([, obj, key]) => obj && obj[key]);
const assets = siteImages.map(([id, obj, key]) => ({ id: `site-${slugify(id)}`, name: id, images: [obj[key]] }));
warnings.push(...(await localizeImages(assets, { ...imgOpts, sample: false })));
siteImages.forEach(([, obj, key], i) => { obj[key] = assets[i].images[0]; });

// Глибоке злиття: об'єкти зливаються, масиви й рядки замінюються
const merge = (a, b) => {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return b === undefined ? a : b;
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = k.startsWith('_') && k !== '_comment' ? out[k] : merge(a?.[k], v);
  return out;
};

async function writePage(urlPath, html) {
  const file = urlPath.endsWith('/') ? path.join(DIST, urlPath, 'index.html') : path.join(DIST, urlPath);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, html);
}

// Товари мовою сторінки. Ключі (id, українські назви категорій і кольорів) лишаються однаковими,
// щоб кошик і перевірка замовлення працювали з будь-якої версії сайту.
function localizeProducts(l) {
  if (l === 'uk') return baseProducts.map((p) => ({ ...p, categoryKey: p.category }));
  const values = i18n[l].values || {};
  const V = (s, what) => {
    if (!s) return s;
    if (values[s]) return values[s];
    warnings.push(`content/i18n/${l}.json: немає перекладу для ${what} «${s}» у values`);
    return s;
  };
  return baseProducts.map((p) => {
    const field = l.charAt(0).toUpperCase() + l.slice(1);
    if (!p[`name${field}`]) warnings.push(`Товар «${p.name}»: немає назви ${l} (колонка «назва ${l}»), показано українську`);
    if (p.description && !p[`description${field}`]) warnings.push(`Товар «${p.name}»: немає опису ${l} (колонка «опис ${l}»), показано український`);
    return {
      ...p,
      name: p[`name${field}`] || p.name,
      description: p[`description${field}`] || p.description,
      categoryKey: p.category,
      category: V(p.category, 'категорії'),
      badge: V(p.badge, 'мітки'),
      colors: p.colors.map((c) => ({ ...c, label: V(c.name, 'кольору') })),
    };
  });
}

const allUrls = [];
const dedupe = (list) => [...new Set(list)];

for (const lang of LANGS) {
  setLocale(lang, i18n[lang].ui || {});
  const site = merge(baseSite, i18n[lang].site || {});
  site.lang = lang;
  const products = localizeProducts(lang);
  site._categories = t.categoryList(products, site);
  const categories = site._categories;

  // Головна
  await writePage(u('/'), t.layout(site, {
    title: site.brand.name,
    description: site.brand.description,
    path: '/',
    body: t.homePage(site, products),
    jsonLd: [t.organizationJsonLd(site)],
    ogImage: products[0]?.images[0],
  }));

  // Схожі товари: спершу з тієї ж категорії, потім інші, лише в наявності
  const relatedFor = (p) =>
    [...products.filter((x) => x.category === p.category), ...products.filter((x) => x.category !== p.category)]
      .filter((x) => x.id !== p.id && x.available)
      .slice(0, 4);

  // Сторінки товарів
  for (const p of products) {
    const plain = p.description.replace(/\s+/g, ' ').trim();
    const catCrumb = p.category ? [[p.category, t.categoryUrl(p.categoryKey)]] : [];
    await writePage(u(t.productUrl(p)), t.layout(site, {
      title: p.name,
      description: plain.length > 160 ? plain.slice(0, 157) + '…' : plain || `${p.name}: ${t.formatPrice(p.price, site)}`,
      path: t.productUrl(p),
      body: t.productPage(site, p, relatedFor(p)),
      jsonLd: [
        t.productJsonLd(site, p),
        t.breadcrumbJsonLd(site, [[L('Головна'), '/'], ...catCrumb, [p.name, t.productUrl(p)]]),
      ],
      ogImage: t.mainImage(p),
      ogType: 'product',
    }));
  }

  // Сторінки категорій
  for (const c of categories) {
    await writePage(u(c.url), t.layout(site, {
      title: c.name,
      description: L('{name}: купити в інтернет-магазині {brand}. Доставка по Україні.', { name: c.name, brand: site.brand.name }),
      path: c.url,
      body: t.categoryPage(site, c, products.filter((p) => p.categoryKey === c.key)),
      jsonLd: [t.breadcrumbJsonLd(site, [[L('Головна'), '/'], [c.name, c.url]])],
      ogImage: c.image,
    }));
  }

  // Інформаційні сторінки з content/pages/*.html (для інших мов content/pages/<мова>/*.html)
  const get = (keyPath) => keyPath.split('.').reduce((o, k) => (o == null ? o : o[k]), site);
  const today = new Date().toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const vars = {
    baseUrl: site.baseUrl,
    phoneHref: site._phoneHref,
    offerDate: site.offerDate || today,
    freeDeliveryText: site.delivery.freeFrom
      ? L('Доставка безкоштовна для замовлень від {sum}.', { sum: t.formatPrice(site.delivery.freeFrom, site) })
      : '',
    socialLinks: (site.seller.socials || [])
      .filter((s) => /^https?:/.test(s.url))
      .map((s) => `<p>${t.esc(s.name)}: <a href="${t.esc(s.url)}" target="_blank" rel="noopener">${t.esc(s.url.replace(/^https?:\/\//, ''))}</a></p>`)
      .join(''),
  };
  const infoPages = [];
  for (const file of (await readdir(new URL('content/pages/', ROOT))).filter((f) => f.endsWith('.html'))) {
    const slug = file.replace(/\.html$/, '');
    let src;
    if (lang === 'uk') src = await readFile(new URL(`content/pages/${file}`, ROOT), 'utf8');
    else {
      try { src = await readFile(new URL(`content/pages/${lang}/${file}`, ROOT), 'utf8'); }
      catch { warnings.push(`content/pages/${lang}/${file}: немає перекладу, показано українську сторінку`); src = await readFile(new URL(`content/pages/${file}`, ROOT), 'utf8'); }
    }
    const meta = {};
    src = src.replace(/<!--\s*(\w+):\s*(.*?)\s*-->\n?/g, (_, k, v) => { meta[k] = v; return ''; });
    // {{#if seller.legalAddress}}…{{/if}}: блок виводиться, лише коли поле заповнене
    const filled = (key) => { const v = get(key); return v != null && String(v).trim() !== '' && !String(v).includes('TODO'); };
    src = src.replace(/\{\{#if\s+([\w.]+)\s*\}\}([\s\S]*?)\{\{\/if\}\}/g, (_, key, inner) => (filled(key) ? inner : ''));
    // Внутрішні посилання в тексті сторінки ведуть на ту саму мову
    src = src.replace(/href="(\/[^"]*)"/g, (_, p) => `href="${u(p)}"`);
    const fill = (s) =>
      s.replace(/\{\{\s*([\w.:]+)\s*\}\}/g, (m, key) => {
        if (key.startsWith('list:')) {
          const arr = get(key.slice(5)) || [];
          return `<ul>${arr.map((x) => `<li>${t.esc(x)}</li>`).join('')}</ul>`;
        }
        if (key in vars) return vars[key];
        const v = get(key);
        if (v === undefined) { warnings.push(`${lang}/${file}: невідома змінна ${m}`); return m; }
        return t.esc(v);
      });
    const urlPath = `/${slug}/`;
    infoPages.push(urlPath);
    await writePage(u(urlPath), t.layout(site, {
      title: fill(meta.title || slug),
      description: fill(meta.description || ''),
      path: urlPath,
      body: t.infoPage(fill(src)),
    }));
  }

  // Каталог усіх товарів (тут же працює пошук ?q=)
  await writePage(u('/catalog/'), t.layout(site, {
    title: L('Каталог товарів'),
    description: L('Каталог {brand}: {list}. Доставка по Україні, оплата при отриманні.', { brand: site.brand.name, list: categories.map((c) => c.name.toLowerCase()).join(', ') }),
    path: '/catalog/',
    body: t.catalogPage(site, products),
    jsonLd: [t.breadcrumbJsonLd(site, [[L('Головна'), '/'], [L('Каталог'), '/catalog/']])],
    ogImage: products[0]?.images[0],
  }));

  // Кошик, подяка, 404 (Cloudflare Pages бере найближчий 404.html вгору по дереву)
  await writePage(u('/cart/'), t.layout(site, { title: L('Кошик'), path: '/cart/', body: t.cartPage(site), noindex: true }));
  await writePage(u('/thanks/'), t.layout(site, { title: L('Дякуємо за замовлення'), path: '/thanks/', body: t.thankYouPage(site), noindex: true }));
  await writePage(u('/404.html'), t.layout(site, { title: L('Сторінку не знайдено'), path: '/404', body: t.notFoundPage(), noindex: true }));

  // Дані для пошуку й кошика. /products.json (українська) також перевіряє замовлення на сервері.
  await writePage(u('/products.json'), JSON.stringify(
    products.map((p) => {
      const img = t.mainImage(p);
      return {
        id: p.id, name: p.name, price: p.price, image: img ? t.thumbUrl(img) : '', available: p.available, url: u(t.productUrl(p)),
        ...(p.colors.length ? { colors: p.colors.map((c) => ({ name: c.name, ...(c.label && c.label !== c.name ? { label: c.label } : {}), ...(t.colorImage(p, c) ? { image: t.thumbUrl(t.colorImage(p, c)) } : {}) })) } : {}),
      };
    }),
  ));

  allUrls.push(...['/', '/catalog/', ...categories.map((c) => c.url), ...products.map((p) => t.productUrl(p)), ...infoPages].map((x) => u(x)));

  // Фід товарів для Google Merchant Center / Meta Commerce (RSS 2.0 з простором імен g:): /feed.xml, /ru/feed.xml
  // Кожен колір — окрема позиція зі спільним g:item_group_id. Перший колір зберігає id товару, решта мають id-<колір>.
  const feedItems = products.flatMap((p) => (p.colors.length < 2 ? [p] : p.colors.map((c, k) => ({
    ...p,
    id: k ? `${p.id}-${slugify(c.name)}` : p.id,
    groupId: p.id,
    color: c.label || c.name,
    name: `${p.name}, ${L('Колір').toLowerCase()} ${(c.label || c.name).toLowerCase()}`,
    images: c.images.length ? c.images.map((i) => p.images[i]) : p.images,
    url: `${t.productUrl(p)}${k ? `?color=${encodeURIComponent(c.name)}` : ''}`,
  }))));
  const abs = (x) => (/^https?:/.test(x) ? x : site.baseUrl + x);
  await writePage(u('/feed.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>${t.esc(site.brand.name)}</title>
<link>${t.esc(abs(u('/')))}</link>
<description>${t.esc(site.brand.description)}</description>
${feedItems.map((p) => {
  const sale = p.oldPrice && p.oldPrice > p.price;
  return `<item>
  <g:id>${t.esc(p.id)}</g:id>
  <g:title>${t.esc(p.name)}</g:title>
  <g:description>${t.esc(p.description.slice(0, 5000))}</g:description>
  <g:link>${t.esc(abs(u(p.url || t.productUrl(p))))}</g:link>
  ${p.groupId ? `<g:item_group_id>${t.esc(p.groupId)}</g:item_group_id>\n  <g:color>${t.esc(p.color)}</g:color>` : ''}
  ${p.images[0] ? `<g:image_link>${t.esc(abs(p.images[0]))}</g:image_link>` : ''}
  ${p.images.slice(1, 11).map((i) => `<g:additional_image_link>${t.esc(abs(i))}</g:additional_image_link>`).join('\n  ')}
  <g:availability>${p.available ? 'in_stock' : 'out_of_stock'}</g:availability>
  <g:price>${(sale ? p.oldPrice : p.price).toFixed(2)} ${site.currency}</g:price>
  ${sale ? `<g:sale_price>${p.price.toFixed(2)} ${site.currency}</g:sale_price>` : ''}
  <g:condition>new</g:condition>
  <g:brand>${t.esc(site.brand.name)}</g:brand>
  ${p.category ? `<g:product_type>${t.esc(p.category)}</g:product_type>` : ''}
  <g:identifier_exists>no</g:identifier_exists>
</item>`;
}).join('\n')}
</channel>
</rss>
`);
}
setLocale('uk');

// sitemap.xml, robots.txt (спільні для всіх мов)
await writePage('/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${dedupe(allUrls).map((x) => `  <url><loc>${t.esc(baseSite.baseUrl + x)}</loc></url>`).join('\n')}
</urlset>
`);
await writePage('/robots.txt', `User-agent: *
${LANGS.map((l) => `Disallow: ${u('/cart/', l)}\nDisallow: ${u('/thanks/', l)}`).join('\n')}
Sitemap: ${baseSite.baseUrl}/sitemap.xml
`);

for (const s of missingStrings()) warnings.push(`content/i18n/*.json → ui: немає перекладу рядка «${s}»`);

console.log(`Готово: ${baseProducts.length} товарів × ${LANGS.length} мови → dist/${sample ? ' (тестові дані)' : ''}`);
const uniq = dedupe(warnings);
if (uniq.length) {
  console.warn(`\nПопередження (${uniq.length}):`);
  for (const w of uniq) console.warn(' - ' + w);
}
if (process.env.STRICT === '1' && uniq.length) process.exit(1);
