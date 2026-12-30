import { slugify } from './products.mjs';
import { imageVariants } from './images.mjs';
import { L, u, lang, LANGS, LANG_LABELS } from './i18n.mjs';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const formatPrice = (n, site) =>
  `${new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(n)}\u00a0${site.currencyLabel}`;

// Адреса категорії будується з української назви (однакова в усіх мовах, різниця лише в префіксі /ru/)
export const categoryUrl = (c) => `/category/${slugify(c)}/`;

// Опис товару з таблиці: абзаци з порожніх рядків, рядки з «- » стають списком.
// Рядок, що закінчується двокрапкою перед списком, стає підзаголовком («Комплектація:»).
export function descriptionToHtml(text) {
  const LI = /^[-•*]\s+/;
  return text
    .split(/\n\s*\n/)
    .map((block) => {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      const out = [];
      let para = [];
      let list = [];
      const flushPara = () => { if (para.length) out.push(`<p>${para.map(esc).join('<br>')}</p>`); para = []; };
      const flushList = () => { if (list.length) out.push(`<ul>${list.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`); list = []; };
      lines.forEach((l, i) => {
        if (LI.test(l)) { flushPara(); list.push(l.replace(LI, '')); return; }
        flushList();
        if (/:$/.test(l) && LI.test(lines[i + 1] || '')) { flushPara(); out.push(`<h3>${esc(l.replace(/:$/, ''))}</h3>`); return; }
        para.push(l);
      });
      flushPara(); flushList();
      return out.join('');
    })
    .join('\n');
}

// Адаптивне фото: <picture> з AVIF і WebP кількох розмірів (див. src/images.mjs).
// Без стиснутих варіантів (тестові SVG, зовнішні посилання) виходить звичайний <img>.
const srcset = (list) => list.map(([u, w]) => `${esc(u)} ${w}w`).join(', ');
export function picture(src, { alt = '', sizes = '100vw', w, h, attrs = '', imgAttrs = '' } = {}) {
  const v = imageVariants(src);
  if (!v) return `<img src="${esc(src)}" alt="${esc(alt)}"${w ? ` width="${w}" height="${h}"` : ''} ${imgAttrs}>`;
  const fallback = v.webp.find(([, ww]) => ww >= 400) || v.webp[v.webp.length - 1];
  return `<picture ${attrs}><source type="image/avif" srcset="${srcset(v.avif)}" sizes="${sizes}"><img src="${esc(fallback[0])}" srcset="${srcset(v.webp)}" sizes="${sizes}" alt="${esc(alt)}" width="${w || v.w}" height="${h || v.h}" decoding="async" ${imgAttrs}></picture>`;
}

// Кольори товару (колонка «кольори»): головний колір перший, у нього своє фото, якщо задано.
// c.name — українська назва (ключ у кошику й замовленні), c.label — підпис мовою сторінки.
export const defaultColor = (p) => (p.colors && p.colors[0]) || null;
export const colorImage = (p, c) => (c && c.images.length ? p.images[c.images[0]] : null);
export const mainImage = (p) => colorImage(p, defaultColor(p)) || p.images[0];
const colorLabel = (c) => c.label || c.name;

// Артикул на сторінці товару: для товару з кольорами — артикул вибраного кольору (app.js міняє його
// разом із кольором), для набору — артикули всіх предметів.
function articleHtml(p) {
  if (!p.articles?.length) return `${esc(L('Код товару'))}: ${esc(p.id)}`;
  const list = p.colors?.[0]?.article ? [p.colors[0].article] : p.articles;
  return `${esc(list.length > 1 ? L('Артикули') : L('Артикул'))}: <span data-article>${esc(list.join(', '))}</span>`;
}

function colorPicker(p) {
  if (!p.colors?.length) return '';
  const c0 = p.colors[0];
  return `<fieldset class="colors" data-colors-for="${esc(p.id)}">
      <legend>${esc(L('Колір'))}: <strong data-color-name>${esc(colorLabel(c0))}</strong></legend>
      <div class="swatches">${p.colors.map((c, i) => `<label class="swatch" title="${esc(colorLabel(c))}"><input type="radio" name="color" value="${esc(c.name)}" data-label="${esc(colorLabel(c))}"${c.article ? ` data-article-value="${esc(c.article)}"` : ''}${i ? '' : ' checked'}${c.images.length ? ` data-img="${c.images[0]}"` : ''}><span class="swatch-dot" style="--c:${esc(c.hex)}"></span><span class="sr-only">${esc(colorLabel(c))}</span></label>`).join('')}</div>
    </fieldset>`;
}

// Мініатюра для кошика й пошуку (products.json)
export const thumbUrl = (src) => imageVariants(src)?.thumb || src;

export const absUrl = (site, p) => (/^https?:/.test(p) ? p : site.baseUrl.replace(/\/$/, '') + p);

const svg = (d, size = 24, extra = '') =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"${extra}>${d}</svg>`;
export const ICONS = {
  menu: svg('<path d="M3 6h18M3 12h18M3 18h18"/>', 26),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>', 26),
  cart: svg('<path d="M3 4h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.7a1.5 1.5 0 0 0 1.5-1.1L21 8H6.2"/><circle cx="9.5" cy="20" r="1.3"/><circle cx="17.5" cy="20" r="1.3"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 22),
  phone: svg('<path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>', 20),
  grid: svg('<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>', 20),
  chevronDown: svg('<path d="M6 9l6 6 6-6"/>', 18),
  arrowRight: svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 18),
  prev: svg('<path d="M15 6l-6 6 6 6"/>', 22),
  next: svg('<path d="M9 6l6 6-6 6"/>', 22),
  truck: svg('<path d="M3 6h11v10H3zM14 9h4l3 3.5V16h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>', 40),
  cash: svg('<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/>', 40),
  return: svg('<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>', 40),
  chat: svg('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>', 40),
  shield: svg('<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>', 40),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 18),
  clock: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', 18),
  mail: svg('<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>', 18),
};
const icon = (name, size) => (size ? ICONS[name].replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`) : ICONS[name]);

// Текстовий логотип «moReko»: частини й кольори задаються в site.json → brand.logoParts
function logo(site, cls = '') {
  if (site.brand.logoImage) return `<img src="${esc(site.brand.logoImage)}" alt="${esc(site.brand.name)}" height="36">`;
  const parts = site.brand.logoParts || [{ text: site.brand.name }];
  return `<span class="logo-word ${cls}">${parts.map((p) => `<span${p.color ? ` style="--c:${esc(p.color)}"` : ''}>${esc(p.text)}</span>`).join('')}</span>`;
}

function paymentBadges() {
  return `<div class="pay-badges" aria-label="${esc(L('Приймаємо до оплати'))}">
    <img src="/img/visa.svg" alt="Visa" width="52" height="32" loading="lazy">
    <img src="/img/mastercard.svg" alt="Mastercard" width="52" height="32" loading="lazy">
  </div>`;
}

// Перемикач мови: та сама сторінка іншою мовою
function langSwitch(path, cls = '') {
  return `<nav class="lang-switch ${cls}" aria-label="${esc(L('Мова сайту'))}">${LANGS.map((l) =>
    `<a href="${esc(u(path, l))}" hreflang="${l}" lang="${l}"${l === lang ? ' aria-current="true"' : ''}>${LANG_LABELS[l]}</a>`).join('')}</nav>`;
}

// path — шлях без мовного префікса («/product/x/»), посилання з префіксом будує u()
export function layout(site, { title, description, path, body, jsonLd = [], ogImage, ogType = 'website', noindex = false }) {
  const fullTitle = path === '/' ? `${site.brand.name} — ${site.brand.tagline}` : `${title} — ${site.brand.name}`;
  const canonical = absUrl(site, u(path));
  const s = site.seller;
  const cats = site._categories || [];
  const infoLinks = site.nav.filter((n) => n.url !== '/catalog/' && !n.url.startsWith('/#'));
  const free = site.delivery.freeFrom ? L('Безкоштовна доставка від {sum}', { sum: formatPrice(site.delivery.freeFrom, site) }) : '';
  const socials = (s.socials || [])
    .filter((x) => /^https?:/.test(x.url))
    .map((x) => `<a href="${esc(x.url)}" rel="noopener" target="_blank">${esc(x.name)}</a>`)
    .join('');
  const current = (url) => (url === path ? ' aria-current="page"' : '');
  const alternates = noindex ? '' : [...LANGS.map((l) => [l, l]), ['x-default', 'uk']]
    .map(([h, l]) => `<link rel="alternate" hreflang="${h}" href="${esc(absUrl(site, u(path, l)))}">`).join('\n');

  return `<!DOCTYPE html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description || site.brand.description)}">
<link rel="canonical" href="${esc(canonical)}">
${alternates}
${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta name="theme-color" content="#0f4f48">
${Object.entries(site.verification || {}).filter(([, v]) => v).map(([k, v]) => `<meta name="${esc(k)}" content="${esc(v)}">`).join('\n')}
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${esc(site.brand.name)}">
<meta property="og:locale" content="${lang === 'ru' ? 'ru_UA' : 'uk_UA'}">
<meta property="og:title" content="${esc(title || site.brand.name)}">
<meta property="og:description" content="${esc(description || site.brand.description)}">
<meta property="og:url" content="${esc(canonical)}">
${ogImage ? `<meta property="og:image" content="${esc(absUrl(site, ogImage))}">` : ''}
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Mulish:wght@400;500;600;700;800&family=Cormorant+Garamond:wght@500&display=swap">
<link rel="stylesheet" href="/styles.css?v=${site._buildId}">
${jsonLd.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body data-free-from="${esc(site.delivery.freeFrom || 0)}">
<a class="skip-link" href="#main">${esc(L('Перейти до вмісту'))}</a>
<div class="topbar">
  <div class="container topbar-inner">
    <span class="topbar-note">${esc(free)}${free ? ' · ' : ''}${esc(L('Оплата при отриманні'))}</span>
    <nav class="topbar-links" aria-label="${esc(L('Інформація'))}">${infoLinks.map((n) => `<a href="${esc(u(n.url))}"${current(n.url)}>${esc(n.title)}</a>`).join('')}</nav>
    ${langSwitch(path)}
  </div>
</div>
<header class="site-header">
  <div class="container header-inner">
    <button class="icon-btn nav-toggle" aria-label="${esc(L('Меню'))}" aria-expanded="false" aria-controls="site-nav">${ICONS.menu}</button>
    <a class="logo" href="${u('/')}" aria-label="${esc(site.brand.name)}: ${esc(L('на головну'))}">${logo(site)}</a>
    <form class="search" action="${u('/catalog/')}" method="get" role="search" data-search>
      <label class="sr-only" for="q">${esc(L('Пошук товарів'))}</label>
      <input id="q" name="q" type="search" placeholder="${esc(L('Пошук товарів'))}" autocomplete="off" maxlength="80">
      <button type="submit" aria-label="${esc(L('Шукати'))}">${ICONS.search}</button>
      <div class="search-results" data-search-results hidden></div>
    </form>
    <a class="header-phone" href="tel:${esc(site._phoneHref)}">${ICONS.phone}<span><strong>${esc(s.phone)}</strong><small>${esc(s.workingHours)}</small></span></a>
    <button class="icon-btn search-toggle" type="button" aria-label="${esc(L('Пошук'))}" data-search-toggle>${ICONS.search}</button>
    <a class="cart-link" href="${u('/cart/')}" aria-label="${esc(L('Кошик'))}">${ICONS.cart}<span class="cart-label">${esc(L('Кошик'))}</span><span class="cart-count" data-cart-count hidden>0</span></a>
  </div>
  <div class="navbar">
    <div class="container navbar-inner">
      <div class="catmenu" data-catmenu>
        <button class="catmenu-btn" type="button" aria-expanded="false" aria-controls="catmenu-panel">${ICONS.grid}<span>${esc(L('Каталог'))}</span>${ICONS.chevronDown}</button>
        <div class="catmenu-panel" id="catmenu-panel" hidden>
          ${cats.map((c) => `<a href="${u(c.url)}">${c.image ? picture(c.image, { w: 48, h: 48, sizes: '48px', imgAttrs: 'loading="lazy"' }) : ''}<span>${esc(c.name)}</span><small>${c.count}</small></a>`).join('')}
          <a href="${u('/catalog/')}" class="catmenu-all"><span>${esc(L('Усі товари'))}</span>${ICONS.arrowRight}</a>
        </div>
      </div>
      <nav class="navbar-links" aria-label="${esc(L('Категорії'))}">${cats.map((c) => `<a href="${u(c.url)}"${current(c.url)}>${esc(c.name)}</a>`).join('')}</nav>
      ${free ? `<span class="navbar-pill">${ICONS.truck.replace(/width="40" height="40"/, 'width="20" height="20"')}${esc(free)}</span>` : ''}
    </div>
  </div>
</header>
<div class="drawer" id="site-nav" hidden>
  <div class="drawer-panel" role="dialog" aria-modal="true" aria-label="${esc(L('Меню'))}">
    <div class="drawer-head"><a class="logo" href="${u('/')}">${logo(site)}</a><button class="icon-btn" type="button" aria-label="${esc(L('Закрити меню'))}" data-drawer-close>${ICONS.close}</button></div>
    <p class="drawer-title">${esc(L('Каталог'))}</p>
    <nav class="drawer-cats">${cats.map((c) => `<a href="${u(c.url)}">${c.image ? picture(c.image, { w: 40, h: 40, sizes: '40px', imgAttrs: 'loading="lazy"' }) : ''}<span>${esc(c.name)}</span></a>`).join('')}<a href="${u('/catalog/')}"><span>${esc(L('Усі товари'))}</span></a></nav>
    <p class="drawer-title">${esc(L('Покупцям'))}</p>
    <nav class="drawer-links">${site.footerNav.map((n) => `<a href="${esc(u(n.url))}">${esc(n.title)}</a>`).join('')}</nav>
    <a class="drawer-phone" href="tel:${esc(site._phoneHref)}">${ICONS.phone}${esc(s.phone)}</a>
    <p class="drawer-hours">${esc(s.workingHours)}</p>
    ${langSwitch(path, 'lang-switch-drawer')}
  </div>
</div>
<main class="main" id="main" tabindex="-1">
${body}
</main>
<footer class="site-footer">
  <div class="container footer-perks">
    <div>${icon('truck', 32)}<p><strong>${esc(L('Доставка по Україні'))}</strong>${esc(free || L('Новою поштою та Укрпоштою'))}</p></div>
    <div>${icon('cash', 32)}<p><strong>${esc(L('Оплата при отриманні'))}</strong>${esc(L('Готівкою або карткою у відділенні'))}</p></div>
    <div>${icon('return', 32)}<p><strong>${esc(L('Обмін і повернення'))}</strong>${esc(L('Протягом {n} днів', { n: site.returns.days }))}</p></div>
  </div>
  <div class="container footer-cols">
    <div class="footer-brand">
      <a href="${u('/')}" class="footer-logo">${logo(site, 'logo-light')}</a>
      <p>${esc(site.brand.tagline)}</p>
      <a class="footer-phone" href="tel:${esc(site._phoneHref)}">${esc(s.phone)}</a>
      <p class="footer-line">${icon('clock')}${esc(s.workingHours)}</p>
      <p class="footer-line">${icon('mail')}<a href="mailto:${esc(s.email)}">${esc(s.email)}</a></p>
      ${socials ? `<p class="footer-socials">${socials}</p>` : ''}
    </div>
    <nav class="footer-col" aria-label="${esc(L('Каталог'))}"><p class="footer-title">${esc(L('Каталог'))}</p>${cats.map((c) => `<a href="${u(c.url)}">${esc(c.name)}</a>`).join('')}<a href="${u('/catalog/')}">${esc(L('Усі товари'))}</a></nav>
    <nav class="footer-col" aria-label="${esc(L('Покупцям'))}"><p class="footer-title">${esc(L('Покупцям'))}</p>${site.footerNav.map((n) => `<a href="${esc(u(n.url))}">${esc(n.title)}</a>`).join('')}</nav>
    <div class="footer-col"><p class="footer-title">${esc(L('Продавець'))}</p>
      <p class="footer-legal">${esc(s.legalName)}<br>${esc(L('РНОКПП / ЄДРПОУ'))} ${esc(s.taxId)}${s.legalAddress ? `<br>${esc(s.legalAddress)}` : ''}</p>
      ${paymentBadges()}
    </div>
  </div>
  <div class="container footer-bottom">© ${new Date().getFullYear()} ${esc(site.brand.name)}. ${esc(L('Ціни вказано в гривнях.'))}</div>
</footer>
<script src="/app.js?v=${site._buildId}" defer></script>
</body>
</html>
`;
}

const discount = (p) => (p.oldPrice && p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0);

function priceHtml(p, site) {
  const sale = p.oldPrice && p.oldPrice > p.price;
  return `${sale ? `<s class="old-price">${formatPrice(p.oldPrice, site)}</s>` : ''}<span class="price${sale ? ' is-sale' : ''}">${formatPrice(p.price, site)}</span>`;
}

function tags(p) {
  const d = discount(p);
  if (!d && !p.badge) return '';
  return `<span class="tags">${d ? `<span class="tag tag-sale">−${d}%</span>` : ''}${p.badge ? `<span class="tag tag-hit">${esc(p.badge)}</span>` : ''}</span>`;
}

export const productUrl = (p) => `/product/${p.id}/`;

export function productCard(p, site, { eager = false, order = 0 } = {}) {
  const img = mainImage(p);
  const c0 = defaultColor(p);
  const sale = discount(p);
  const href = u(productUrl(p));
  return `<article class="card${p.available ? '' : ' is-out'}" data-name="${esc(p.name.toLowerCase())}" data-price="${p.price}" data-discount="${sale}" data-order="${order}">
  <a href="${href}" class="card-img" tabindex="-1" aria-hidden="true">${
    img ? picture(img, { alt: '', w: 600, h: 600, sizes: '(max-width: 640px) 46vw, (max-width: 1100px) 31vw, 280px', imgAttrs: eager ? 'fetchpriority="high"' : 'loading="lazy"' }) : '<span class="no-img"></span>'
  }${tags(p)}</a>
  <div class="card-body">
    <h3 class="card-title"><a href="${href}">${esc(p.name)}</a></h3>
    ${p.colors?.length > 1 ? `<span class="card-colors" role="img" aria-label="${esc(L('Кольори'))}: ${esc(p.colors.map(colorLabel).join(', '))}">${p.colors.map((c) => `<span style="--c:${esc(c.hex)}"></span>`).join('')}</span>` : ''}
    ${sale ? `<span class="card-save">${esc(L('Економія'))} ${formatPrice(p.oldPrice - p.price, site)}</span>` : '<span class="card-save is-empty"></span>'}
    <div class="card-foot">
      <div class="card-price">${priceHtml(p, site)}</div>
      ${
        p.available
          ? `<button class="card-buy" type="button" data-add-to-cart="${esc(p.id)}"${c0 ? ` data-color="${esc(c0.name)}"` : ''} aria-label="${esc(L('Додати в кошик'))}: ${esc(p.name)}${c0 ? `, ${esc(colorLabel(c0).toLowerCase())}` : ''}">${ICONS.cart}</button>`
          : `<span class="card-out">${esc(L('Немає в наявності'))}</span>`
      }
    </div>
  </div>
</article>`;
}

const grid = (list, site, eagerCount = 0) =>
  `<div class="grid" data-grid>${list.map((p, i) => productCard(p, site, { eager: i < eagerCount, order: i })).join('\n')}</div>`;

// Горизонтальна стрічка товарів зі стрілками (як каруселі «Хіти», «Новинки»)
const rail = (list, site, label) => `<div class="rail" data-rail>
  <div class="rail-track" tabindex="0" aria-label="${esc(label)}">${list.map((p, i) => productCard(p, site, { order: i })).join('\n')}</div>
  <button class="rail-btn rail-prev" type="button" aria-label="${esc(L('Попередні товари'))}" data-rail-prev hidden>${ICONS.prev}</button>
  <button class="rail-btn rail-next" type="button" aria-label="${esc(L('Наступні товари'))}" data-rail-next hidden>${ICONS.next}</button>
</div>`;

const secHead = (title, link, linkText = L('Дивитися всі')) =>
  `<div class="sec-head"><h2 class="section-title">${esc(title)}</h2>${link ? `<a class="btn-soft" href="${u(link)}">${esc(linkText)}${ICONS.arrowRight}</a>` : ''}</div>`;

// Категорії: фото з site.json → categories (ключ — українська назва), інакше перше фото товару.
// p.categoryKey — українська назва (з неї адреса), p.category — назва мовою сторінки.
export function categoryList(products, site = {}) {
  const map = new Map();
  for (const p of products) {
    if (!p.category) continue;
    const key = p.categoryKey || p.category;
    const c = map.get(key) || { key, name: p.category, url: categoryUrl(key), count: 0, image: site.categories?.[key]?.image || p.images[0] || '' };
    c.count++;
    map.set(key, c);
  }
  return [...map.values()];
}

const plural = (n, one, few, many) => {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
};
const goodsCount = (n) => `${n} ${plural(n, L('товар'), L('товари'), L('товарів'))}`;

export function homePage(site, products) {
  const h = site.home;
  const cats = site._categories || categoryList(products, site);
  const promos = (h.promos || []).map((pr) => ({ ...pr, cat: cats.find((c) => c.key === pr.category) })).filter((pr) => pr.cat);
  const benefits = (h.benefits || []).map((b) => (typeof b === 'string' ? { title: b, icon: 'check' } : b));
  const about = h.about;
  // «Найкращі пропозиції»: по черзі з кожної категорії, щоб не повторювати першу стрічку
  const pools = cats.map((c) => products.filter((p) => (p.categoryKey || p.category) === c.key && p.available).sort((a, b) => discount(b) - discount(a) || a.sort - b.sort));
  const best = [];
  for (let i = 0; best.length < 8 && pools.some((p) => p[i]); i++) pools.forEach((p) => p[i] && best.length < 8 && best.push(p[i]));

  return `<div class="container">
<section class="hero-wrap">
  <div class="hero">
    ${h.image ? picture(h.image, { w: 1050, h: 848, sizes: '(max-width: 900px) 100vw, 780px', attrs: 'class="hero-bg"', imgAttrs: 'class="hero-img" fetchpriority="high"' }) : ''}
    <div class="hero-text">
      <p class="hero-kicker">${esc(h.kicker)}</p>
      <h1 class="hero-title">${esc(h.title)}</h1>
      ${h.subtitle ? `<p class="hero-sub">${esc(h.subtitle)}</p>` : ''}
      <a class="btn btn-light" href="${u('/catalog/')}">${esc(h.button)}${ICONS.next}</a>
    </div>
  </div>
  ${promos.length ? `<div class="promos">${promos
    .map((pr) => `<a class="promo" href="${u(pr.cat.url)}">
      <span class="promo-text"><strong>${esc(pr.cat.name)}</strong><span>${esc(pr.text || '')}</span><span class="promo-link">${esc(L('Переглянути'))}${ICONS.arrowRight}</span></span>
      ${pr.cat.image ? picture(pr.cat.image, { w: 300, h: 300, sizes: '180px', imgAttrs: 'loading="lazy"' }) : ''}
    </a>`).join('')}</div>` : ''}
</section>

${benefits.length ? `<ul class="benefits">${benefits
  .map((b) => `<li>${icon(b.icon || 'check', 40)}<strong>${esc(b.title)}</strong>${b.text ? `<span>${esc(b.text)}</span>` : ''}</li>`).join('')}</ul>` : ''}

${cats.length ? `<section class="section">
${secHead(L('Категорії'), '/catalog/', L('Усі товари'))}
<div class="cats">${cats.map((c) => `<a class="cat" href="${u(c.url)}">${c.image ? picture(c.image, { w: 300, h: 300, sizes: '(max-width: 640px) 40vw, 220px', imgAttrs: 'loading="lazy"' }) : '<span class="no-img"></span>'}<span class="cat-name">${esc(c.name)}</span><span class="cat-count">${goodsCount(c.count)}</span></a>`).join('')}</div>
</section>` : ''}

${best.length ? `<section class="section" id="catalog">${secHead(L('Найкращі пропозиції'), '/catalog/')}${rail(best, site, L('Найкращі пропозиції'))}</section>` : `<p class="empty">${esc(L('Товари скоро з’являться.'))}</p>`}

${cats.map((c) => {
  const list = products.filter((p) => (p.categoryKey || p.category) === c.key);
  return `<section class="section">${secHead(c.name, c.url)}${rail(list, site, c.name)}</section>`;
}).join('\n')}

${about ? `<section class="about">
  ${about.image ? `<div class="about-img">${picture(about.image, { w: 900, h: 600, sizes: '(max-width: 900px) 100vw, 560px', imgAttrs: 'loading="lazy"' })}</div>` : ''}
  <div class="about-text">
    <h2>${esc(about.title)}</h2>
    ${(about.text || []).map((t) => `<p>${esc(t)}</p>`).join('')}
    ${about.facts ? `<ul class="facts">${about.facts.map(([n, l]) => `<li><strong>${esc(n)}</strong><span>${esc(l)}</span></li>`).join('')}</ul>` : ''}
    ${about.link ? `<a class="btn-outline" href="${esc(u(about.link))}">${esc(L('Детальніше про нас'))}</a>` : ''}
  </div>
</section>` : ''}

<section class="cta">
  <div>
    <h2>${esc(L('Потрібна допомога з вибором?'))}</h2>
    <p>${esc(L('Зателефонуйте нам: підкажемо розмір, колір і комплектацію, оформимо замовлення за кілька хвилин.'))}</p>
  </div>
  <a class="btn btn-accent" href="tel:${esc(site._phoneHref)}">${ICONS.phone}${esc(site.seller.phone)}</a>
</section>
</div>`;
}

const crumb = (href, text) => `<a href="${u(href)}">${esc(text)}</a><span>/</span>`;

function listing(site, { title, products, current, crumbs, search = false }) {
  const cats = site._categories || [];
  return `<div class="container">
<nav class="breadcrumbs" aria-label="${esc(L('Навігація'))}">${crumbs}</nav>
<h1 class="page-title">${esc(title)}</h1>
<div class="chips">
  <a class="chip" href="${u('/catalog/')}"${current === '/catalog/' ? ' aria-current="page"' : ''}>${esc(L('Усі товари'))}</a>
  ${cats.map((c) => `<a class="chip" href="${u(c.url)}"${current === c.url ? ' aria-current="page"' : ''}>${esc(c.name)} <small>${c.count}</small></a>`).join('')}
</div>
<div class="toolbar">
  <p class="toolbar-count" data-count>${goodsCount(products.length)}</p>
  ${search ? '<p class="search-note" data-search-note hidden></p>' : ''}
  <label class="sort">${esc(L('Сортування'))}
    <select data-sort>
      <option value="order">${esc(L('За популярністю'))}</option>
      <option value="price-asc">${esc(L('Спершу дешевші'))}</option>
      <option value="price-desc">${esc(L('Спершу дорожчі'))}</option>
      <option value="discount">${esc(L('Найбільша знижка'))}</option>
    </select>
  </label>
</div>
${grid(products, site, 4)}
${search ? `<p class="empty" data-search-empty hidden>${esc(L('Нічого не знайдено. Спробуйте іншу назву або'))} <a href="${u('/catalog/')}">${esc(L('перегляньте всі товари'))}</a>.</p>` : ''}
</div>`;
}

export function categoryPage(site, cat, products) {
  return listing(site, {
    title: cat.name,
    products,
    current: cat.url,
    crumbs: `${crumb('/', L('Головна'))}${crumb('/catalog/', L('Каталог'))}<span>${esc(cat.name)}</span>`,
  });
}

export function catalogPage(site, products) {
  return listing(site, {
    title: L('Каталог товарів'),
    products,
    current: '/catalog/',
    crumbs: `${crumb('/', L('Головна'))}<span>${esc(L('Каталог'))}</span>`,
    search: true,
  });
}

export function productPage(site, p, related = []) {
  const d = discount(p);
  const main = mainImage(p);
  const mainIdx = Math.max(0, p.images.indexOf(main));
  // Мініатюра, що належить кольору: клік по ній перемикає й колір
  const thumbColor = (i) => (p.colors || []).find((c) => c.images.includes(i));
  const gallery = p.images.length
    ? `<div class="gallery">
  <a href="${esc(main)}" target="_blank" rel="noopener" class="gallery-zoom" aria-label="${esc(L('Відкрити фото в повному розмірі'))}">${picture(main, { alt: p.name, w: 900, h: 900, sizes: '(max-width: 900px) 100vw, 600px', imgAttrs: 'class="gallery-main" fetchpriority="high" data-gallery-main' })}${tags(p)}</a>
  ${
    p.images.length > 1
      ? `<div class="gallery-thumbs">${p.images
          .map((src, i) => {
            const v = imageVariants(src);
            const data = v ? ` data-avif="${srcset(v.avif)}" data-webp="${srcset(v.webp)}"` : '';
            const tc = thumbColor(i);
            return `<button type="button" data-gallery-thumb="${esc(src)}" data-index="${i}"${tc ? ` data-color="${esc(tc.name)}"` : ''}${data}${i === mainIdx ? ' aria-current="true"' : ''}>${picture(src, { alt: `${p.name}, ${L('фото')} ${i + 1}`, w: 120, h: 120, sizes: '80px', imgAttrs: 'loading="lazy"' })}</button>`;
          })
          .join('')}</div>`
      : ''
  }
</div>`
    : '<div class="gallery"><span class="no-img"></span></div>';

  const catUrl = p.category ? categoryUrl(p.categoryKey || p.category) : null;
  const crumbs = `${crumb('/', L('Головна'))}${catUrl ? crumb(catUrl, p.category) : ''}<span>${esc(p.name)}</span>`;
  const agree = L('Погоджуюсь з <a href="{offer}" target="_blank">офертою</a> та <a href="{privacy}" target="_blank">політикою конфіденційності</a>', { offer: u('/offer/'), privacy: u('/privacy/') });

  return `<div class="container">
<nav class="breadcrumbs" aria-label="${esc(L('Навігація'))}">${crumbs}</nav>
<div class="product">
  ${gallery}
  <div class="product-info">
    <h1>${esc(p.name)}</h1>
    <div class="product-meta">
      <span class="stock ${p.available ? 'in' : 'out'}">${esc(p.available ? L('В наявності') : L('Немає в наявності'))}</span>
      <span class="muted">${articleHtml(p)}</span>
    </div>
    ${colorPicker(p)}
    <div class="price-box">
      <div class="product-price">${priceHtml(p, site)}</div>
      ${d ? `<p class="savings">${esc(L('Ви економите'))} ${formatPrice(p.oldPrice - p.price, site)} (−${d}%)</p>` : ''}
      ${
        p.available
          ? `<div class="buy-row">
        <div class="stepper">
          <button type="button" data-step="-1" aria-label="${esc(L('Менше'))}">−</button>
          <input type="number" inputmode="numeric" min="1" max="99" value="1" data-qty-for="${esc(p.id)}" aria-label="${esc(L('Кількість'))}">
          <button type="button" data-step="1" aria-label="${esc(L('Більше'))}">+</button>
        </div>
        <button class="btn btn-buy" data-add-to-cart="${esc(p.id)}" data-go-cart>${ICONS.cart}${esc(L('Купити'))}</button>
        <button class="btn-outline btn-quick" type="button" data-quick-open aria-expanded="false">${esc(L('Купити в один клік'))}</button>
      </div>
      <form class="quick-order" data-quick-order="${esc(p.id)}" hidden novalidate>
        <p>${esc(L("Залиште ім'я та телефон, і ми передзвонимо, щоб оформити замовлення."))}</p>
        <label>${esc(L("Ім'я"))}<input name="name" required autocomplete="name" maxlength="100"></label>
        <label>${esc(L('Телефон'))}<input name="phone" type="tel" inputmode="tel" placeholder="+380 XX XXX XX XX" required autocomplete="tel" maxlength="20"></label>
        <input name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
        <label class="agree"><input type="checkbox" name="agree" required> <span>${agree}</span></label>
        <p class="form-error" data-form-error hidden></p>
        <button class="btn" type="submit">${esc(L('Замовити'))}</button>
      </form>
      <div class="sticky-buy" aria-hidden="true">
        <span class="sticky-price">${formatPrice(p.price, site)}</span>
        <button class="btn" data-add-to-cart="${esc(p.id)}" data-go-cart tabindex="-1">${esc(L('Купити'))}</button>
      </div>`
          : `<p class="muted">${esc(L('Цього товару зараз немає. Зателефонуйте, і ми підкажемо схожий.'))}</p>`
      }
    </div>
    <ul class="perks">
      <li>${icon('truck', 28)}<span><strong>${esc(L('Швидка доставка'))}</strong><a href="${u('/delivery-payment/')}">${esc(L('відправка за {time}', { time: site.delivery.processingTime }))}</a></span></li>
      <li>${icon('cash', 28)}<span><strong>${esc(L('Оплата при отриманні'))}</strong><a href="${u('/delivery-payment/')}">${esc(L('готівкою або карткою у відділенні'))}</a></span></li>
      <li>${icon('return', 28)}<span><strong>${esc(L('Обмін і повернення'))}</strong><a href="${u('/returns/')}">${esc(L('протягом {n} днів', { n: site.returns.days }))}</a></span></li>
      <li>${icon('chat', 28)}<span><strong>${esc(L('Консультація'))}</strong><a href="tel:${esc(site._phoneHref)}">${esc(site.seller.phone)}</a></span></li>
    </ul>
  </div>
</div>
${p.description ? `<section class="product-about"><h2>${esc(L('Опис'))}</h2><div class="product-desc">${descriptionToHtml(p.description)}</div></section>` : ''}
${related.length ? `<section class="section">${secHead(L('Вам також може сподобатися'), catUrl || '/catalog/')}${rail(related, site, L('Схожі товари'))}</section>` : ''}
</div>`;
}

export function productJsonLd(site, p) {
  const url = absUrl(site, u(productUrl(p)));
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    sku: p.id,
    description: p.description.slice(0, 5000),
    image: p.images.map((i) => absUrl(site, i)),
    brand: { '@type': 'Brand', name: site.brand.name },
    ...(p.category ? { category: p.category } : {}),
    offers: {
      '@type': 'Offer',
      url,
      price: p.price.toFixed(2),
      priceCurrency: site.currency,
      availability: p.available ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@type': 'Organization', name: site.brand.name },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'UA',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: site.returns.days,
        returnMethod: 'https://schema.org/ReturnByMail',
        returnFees: 'https://schema.org/ReturnShippingFees',
      },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'UA' },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 2, unitCode: 'DAY' },
          transitTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 3, unitCode: 'DAY' },
        },
      },
    },
  };
}

// items: [[назва, шлях без префікса], …]
export function breadcrumbJsonLd(site, items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: absUrl(site, u(url)) })),
  };
}

export function organizationJsonLd(site) {
  const s = site.seller;
  return {
    '@context': 'https://schema.org',
    '@type': 'OnlineStore',
    name: site.brand.name,
    legalName: s.legalName,
    url: absUrl(site, u('/')),
    logo: absUrl(site, '/img/favicon.svg'),
    email: s.email,
    telephone: s.phone,
    ...(s.legalAddress ? { address: { '@type': 'PostalAddress', streetAddress: s.legalAddress, addressCountry: 'UA' } } : {}),
    sameAs: (s.socials || []).map((x) => x.url).filter((u) => /^https?:/.test(u)),
  };
}

export function cartPage(site) {
  const agree = L('Я ознайомився(-лась) і погоджуюсь з <a href="{offer}" target="_blank">умовами публічної оферти</a> та <a href="{privacy}" target="_blank">політикою конфіденційності</a>.', { offer: u('/offer/'), privacy: u('/privacy/') });
  return `<div class="container">
<nav class="breadcrumbs" aria-label="${esc(L('Навігація'))}">${crumb('/', L('Головна'))}<span>${esc(L('Кошик'))}</span></nav>
<h1 class="page-title">${esc(L('Кошик'))}</h1>
<div data-cart-root>
  <div class="empty-cart" data-cart-empty hidden>
    ${ICONS.cart.replace(/width="24" height="24"/, 'width="56" height="56"')}
    <p>${esc(L('Ваш кошик порожній.'))}</p>
    <a class="btn" href="${u('/catalog/')}">${esc(L('Перейти до каталогу'))}</a>
  </div>
  <div class="cart-layout" data-cart-filled hidden>
    <div class="cart-main">
      <ul class="cart-list" data-cart-items></ul>
      <a href="${u('/catalog/')}" class="continue">← ${esc(L('Продовжити покупки'))}</a>

      <form class="checkout" data-checkout novalidate>
        <h2>${esc(L('Оформлення замовлення'))}</h2>
        <div class="form-grid">
          <label>${esc(L("Ім'я та прізвище"))}*<input name="name" required autocomplete="name" maxlength="100"></label>
          <label>${esc(L('Телефон'))}*<input name="phone" type="tel" inputmode="tel" required autocomplete="tel" placeholder="+380 XX XXX XX XX" maxlength="20"></label>
          <label>Email<input name="email" type="email" autocomplete="email" maxlength="100"></label>
          <label>${esc(L('Спосіб доставки'))}*
            <select name="delivery" required data-delivery>${site.delivery.methods.map((m) => `<option>${esc(m)}</option>`).join('')}</select>
          </label>
          <label class="ac full">${esc(L('Місто'))}*<input name="city" required autocomplete="off" maxlength="100" placeholder="${esc(L('Почніть вводити назву'))}" data-np-city role="combobox" aria-autocomplete="list" aria-expanded="false"><input type="hidden" name="cityRef"></label>
          <label class="ac full"><span data-address-label>${esc(L('Відділення або поштомат'))}*</span><input name="address" required maxlength="200" autocomplete="off" data-np-warehouse role="combobox" aria-autocomplete="list" aria-expanded="false"><small class="field-hint" data-address-hint>${esc(L('Спершу оберіть місто, потім номер відділення або вулицю'))}</small></label>
          <label class="full">${esc(L('Спосіб оплати'))}*
            <select name="payment" required>${site.payment.methods.map((m) => `<option>${esc(m)}</option>`).join('')}</select>
          </label>
          <label class="full">${esc(L('Коментар'))}<textarea name="comment" rows="3" maxlength="1000"></textarea></label>
          <label class="hp" aria-hidden="true">${esc(L('Не заповнюйте'))}<input name="website" tabindex="-1" autocomplete="off"></label>
        </div>
        <label class="agree"><input type="checkbox" name="agree" required> <span>${agree}</span></label>
        <p class="form-error" data-form-error hidden></p>
        <button class="btn btn-wide" type="submit">${esc(L('Замовити на'))} <span data-cart-total></span></button>
        <p class="muted small">${esc(L("Після оформлення ми зв'яжемося з вами для підтвердження. Оплата при отриманні у відділенні, передоплата не потрібна."))}</p>
      </form>
    </div>
    <aside class="cart-summary">
      <p class="summary-title">${esc(L('Разом'))}</p>
      <p class="cart-total"><strong data-cart-total></strong></p>
      ${site.delivery.freeFrom ? '<p class="free-shipping" data-free-shipping></p>' : ''}
      <ul class="summary-perks">
        <li>${ICONS.check}${esc(L('Оплата при отриманні'))}</li>
        <li>${ICONS.check}${esc(L('Відправка за {time}', { time: site.delivery.processingTime }))}</li>
        <li>${ICONS.check}${esc(L('Обмін і повернення {n} днів', { n: site.returns.days }))}</li>
      </ul>
      <p class="checkout-help">${esc(L('Потрібна допомога?'))} <a href="tel:${esc(site._phoneHref)}">${esc(site.seller.phone)}</a></p>
    </aside>
  </div>
</div>
</div>`;
}

export function infoPage(html) {
  return `<div class="container"><article class="info-page">${html}</article></div>`;
}

export function thankYouPage(site) {
  return `<div class="container"><section class="info-page thanks">
<span class="thanks-icon">${ICONS.check.replace(/width="18" height="18"/, 'width="40" height="40"')}</span>
<h1>${esc(L('Замовлення прийнято'))}</h1>
<p>${esc(site.order.successMessage)}</p>
<p data-order-number></p>
<p><a class="btn" href="${u('/catalog/')}">${esc(L('Повернутися до каталогу'))}</a></p>
</section></div>`;
}

export function notFoundPage() {
  return `<div class="container"><section class="info-page thanks">
<h1>${esc(L('Сторінку не знайдено'))}</h1>
<p>${esc(L('Можливо, товар більше не продається або посилання застаріло.'))}</p>
<p><a class="btn" href="${u('/catalog/')}">${esc(L('До каталогу'))}</a></p>
</section></div>`;
}
