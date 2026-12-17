import { readFile, writeFile, mkdir, rm, cp, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProducts, slugify } from './products.mjs';
import { localizeImages } from './images.mjs';
import * as t from './templates.mjs';

const ROOT = new URL('../', import.meta.url);
const rootDir = fileURLToPath(ROOT);
const DIST = path.join(rootDir, 'dist');
const sample = process.argv.includes('--sample');

const warnings = [];
const site = JSON.parse(await readFile(new URL('content/site.json', ROOT), 'utf8'));
if (process.env.SITE_URL) site.baseUrl = process.env.SITE_URL;
site.baseUrl = site.baseUrl.replace(/\/$/, '');
site._buildId = Date.now().toString(36);
site._phoneHref = String(site.seller.phone).replace(/[^\d+]/g, '');

// Перевірка незаповнених реквізитів: для мерчанта вони обов'язкові.
(function findTodos(obj, prefix = '') {
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith('_')) continue;
    if (typeof v === 'string' && v.includes('TODO')) warnings.push(`content/site.json: ${prefix}${k} ще не заповнено`);
    else if (v && typeof v === 'object') findTodos(v, `${prefix}${k}.`);
  }
})(site);
for (const k of ['legalName', 'taxId', 'legalAddress', 'actualAddress', 'iban', 'bank', 'phone', 'email']) {
  if (!String(site.seller[k] || '').trim()) warnings.push(`content/site.json: seller.${k} порожнє (на сайті рядок прихований)`);
}

const { products, warnings: pw } = await loadProducts({ sample, root: ROOT });
warnings.push(...pw);

await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });
await cp(path.join(rootDir, 'static'), DIST, { recursive: true });
if (sample) await cp(path.join(rootDir, 'data', 'sample-img'), path.join(DIST, 'img', 'sample'), { recursive: true });

const imgOpts = { distDir: DIST, cacheDir: path.join(rootDir, '.cache', 'img'), staticDir: path.join(rootDir, 'static'), sample };
warnings.push(...(await localizeImages(products, imgOpts)));

// Фото сайту (банер, «Про нас», категорії) стискаються тим самим конвеєром
const siteImages = [
  ['home', site.home, 'image'],
  ['about', site.home.about, 'image'],
  ...Object.entries(site.categories || {}).map(([name, c]) => [`cat-${name}`, c, 'image']),
].filter(([, obj, key]) => obj && obj[key]);
const assets = siteImages.map(([id, obj, key]) => ({ id: `site-${slugify(id)}`, name: id, images: [obj[key]] }));
warnings.push(...(await localizeImages(assets, { ...imgOpts, sample: false })));
siteImages.forEach(([, obj, key], i) => { obj[key] = assets[i].images[0]; });
site._categories = t.categoryList(products, site);

async function writePage(urlPath, html) {
  const file = urlPath.endsWith('/') ? path.join(DIST, urlPath, 'index.html') : path.join(DIST, urlPath);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, html);
}

// Головна
await writePage('/', t.layout(site, {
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
  await writePage(`/product/${p.id}/`, t.layout(site, {
    title: p.name,
    description: plain.length > 160 ? plain.slice(0, 157) + '…' : plain || `${p.name}: ${t.formatPrice(p.price, site)}`,
    path: `/product/${p.id}/`,
    body: t.productPage(site, p, relatedFor(p)),
    jsonLd: [
      t.productJsonLd(site, p),
      t.breadcrumbJsonLd(site, [['Головна', '/'], ...(p.category ? [[p.category, t.categoryUrl(p.category)]] : []), [p.name, `/product/${p.id}/`]]),
    ],
    ogImage: t.mainImage(p),
    ogType: 'product',
  }));
}

// Сторінки категорій
const categories = site._categories;
for (const c of categories) {
  await writePage(c.url, t.layout(site, {
    title: c.name,
    description: `${c.name}: купити в інтернет-магазині ${site.brand.name}. Доставка по Україні.`,
    path: c.url,
    body: t.categoryPage(site, c.name, products.filter((p) => p.category === c.name)),
    jsonLd: [t.breadcrumbJsonLd(site, [['Головна', '/'], [c.name, c.url]])],
    ogImage: c.image,
  }));
}

// Інформаційні сторінки з content/pages/*.html
const get = (keyPath) => keyPath.split('.').reduce((o, k) => (o == null ? o : o[k]), site);
const today = new Date().toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric' });
const vars = {
  baseUrl: site.baseUrl,
  phoneHref: site._phoneHref,
  offerDate: site.offerDate || today,
  freeDeliveryText: site.delivery.freeFrom
    ? `Доставка безкоштовна для замовлень від ${t.formatPrice(site.delivery.freeFrom, site)}.`
    : '',
  socialLinks: (site.seller.socials || [])
    .filter((s) => /^https?:/.test(s.url))
    .map((s) => `<p>${t.esc(s.name)}: <a href="${t.esc(s.url)}" target="_blank" rel="noopener">${t.esc(s.url.replace(/^https?:\/\//, ''))}</a></p>`)
    .join(''),
};
const infoPages = [];
for (const file of (await readdir(new URL('content/pages/', ROOT))).filter((f) => f.endsWith('.html'))) {
  const slug = file.replace(/\.html$/, '');
  let src = await readFile(new URL(`content/pages/${file}`, ROOT), 'utf8');
  const meta = {};
  src = src.replace(/<!--\s*(\w+):\s*(.*?)\s*-->\n?/g, (_, k, v) => { meta[k] = v; return ''; });
  // {{#if seller.legalAddress}}…{{/if}}: блок виводиться, лише коли поле заповнене
  const filled = (key) => { const v = get(key); return v != null && String(v).trim() !== '' && !String(v).includes('TODO'); };
  src = src.replace(/\{\{#if\s+([\w.]+)\s*\}\}([\s\S]*?)\{\{\/if\}\}/g, (_, key, inner) => (filled(key) ? inner : ''));
  const fill = (s) =>
    s.replace(/\{\{\s*([\w.:]+)\s*\}\}/g, (m, key) => {
      if (key.startsWith('list:')) {
        const arr = get(key.slice(5)) || [];
        return `<ul>${arr.map((x) => `<li>${t.esc(x)}</li>`).join('')}</ul>`;
      }
      if (key in vars) return vars[key];
      const v = get(key);
      if (v === undefined) { warnings.push(`${file}: невідома змінна ${m}`); return m; }
      return t.esc(v);
    });
  const urlPath = `/${slug}/`;
  infoPages.push(urlPath);
  await writePage(urlPath, t.layout(site, {
    title: fill(meta.title || slug),
    description: fill(meta.description || ''),
    path: urlPath,
    body: t.infoPage(fill(src)),
  }));
}

// Каталог усіх товарів (тут же працює пошук ?q=)
await writePage('/catalog/', t.layout(site, {
  title: 'Каталог товарів',
  description: `Каталог ${site.brand.name}: ${categories.map((c) => c.name.toLowerCase()).join(', ')}. Доставка по Україні, оплата при отриманні.`,
  path: '/catalog/',
  body: t.catalogPage(site, products),
  jsonLd: [t.breadcrumbJsonLd(site, [['Головна', '/'], ['Каталог', '/catalog/']])],
  ogImage: products[0]?.images[0],
}));

// Кошик, подяка, 404
await writePage('/cart/', t.layout(site, { title: 'Кошик', path: '/cart/', body: t.cartPage(site), noindex: true }));
await writePage('/thanks/', t.layout(site, { title: 'Дякуємо за замовлення', path: '/thanks/', body: t.thankYouPage(site), noindex: true }));
await writePage('/404.html', t.layout(site, { title: 'Сторінку не знайдено', path: '/404', body: t.notFoundPage(), noindex: true }));

// Дані для кошика і для перевірки замовлення на сервері (ціни беруться звідси, а не з браузера)
await writePage('/products.json', JSON.stringify(
  products.map((p) => {
    const img = t.mainImage(p);
    return {
      id: p.id, name: p.name, price: p.price, image: img ? t.thumbUrl(img) : '', available: p.available, url: `/product/${p.id}/`,
      ...(p.colors.length ? { colors: p.colors.map((c) => ({ name: c.name, ...(t.colorImage(p, c) ? { image: t.thumbUrl(t.colorImage(p, c)) } : {}) })) } : {}),
    };
  }),
));

// sitemap.xml, robots.txt
const urls = ['/', '/catalog/', ...categories.map((c) => c.url), ...products.map((p) => `/product/${p.id}/`), ...infoPages];
await writePage('/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${t.esc(site.baseUrl + u)}</loc></url>`).join('\n')}
</urlset>
`);
await writePage('/robots.txt', `User-agent: *
Disallow: /cart/
Disallow: /thanks/
Sitemap: ${site.baseUrl}/sitemap.xml
`);

// Фід товарів для Google Merchant Center / Meta Commerce (RSS 2.0 з простором імен g:)
const abs = (u) => (/^https?:/.test(u) ? u : site.baseUrl + u);
await writePage('/feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
<channel>
<title>${t.esc(site.brand.name)}</title>
<link>${t.esc(site.baseUrl)}</link>
<description>${t.esc(site.brand.description)}</description>
${products.map((p) => {
  const sale = p.oldPrice && p.oldPrice > p.price;
  return `<item>
  <g:id>${t.esc(p.id)}</g:id>
  <g:title>${t.esc(p.name)}</g:title>
  <g:description>${t.esc(p.description.slice(0, 5000))}</g:description>
  <g:link>${t.esc(abs(`/product/${p.id}/`))}</g:link>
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

console.log(`Готово: ${products.length} товарів, ${infoPages.length} інформаційних сторінок → dist/${sample ? ' (тестові дані)' : ''}`);
if (warnings.length) {
  console.warn(`\nПопередження (${warnings.length}):`);
  for (const w of warnings) console.warn(' - ' + w);
}
if (process.env.STRICT === '1' && warnings.length) process.exit(1);
