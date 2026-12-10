import { slugify } from './products.mjs';
import { imageVariants } from './images.mjs';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const formatPrice = (n, site) =>
  `${new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(n)}\u00a0${site.currencyLabel}`;

export const categoryUrl = (c) => `/category/${slugify(c)}/`;

// Опис товару з таблиці: абзаци з порожніх рядків, рядки з «- » стають списком.
export function descriptionToHtml(text) {
  return text
    .split(/\n\s*\n/)
    .map((block) => {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length && lines.every((l) => /^[-•*]\s+/.test(l)))
        return `<ul>${lines.map((l) => `<li>${esc(l.replace(/^[-•*]\s+/, ''))}</li>`).join('')}</ul>`;
      return `<p>${lines.map(esc).join('<br>')}</p>`;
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

// Мініатюра для кошика (products.json)
export const thumbUrl = (src) => imageVariants(src)?.thumb || src;

const absUrl = (site, p) => (/^https?:/.test(p) ? p : site.baseUrl.replace(/\/$/, '') + p);

const ICONS = {
  menu: '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  bag: '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M5 8h14l-1 13H6L5 8Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 10V6a3 3 0 0 1 6 0v4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  grid: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></g></svg>',
};

// Текстовий логотип «moReko»: частини й кольори задаються в site.json → brand.logoParts
function logo(site, cls = '') {
  if (site.brand.logoImage) return `<img src="${esc(site.brand.logoImage)}" alt="${esc(site.brand.name)}" height="36">`;
  const parts = site.brand.logoParts || [{ text: site.brand.name }];
  return `<span class="logo-word ${cls}">${parts.map((p) => `<span${p.color ? ` style="color:${esc(p.color)}"` : ''}>${esc(p.text)}</span>`).join('')}</span>`;
}

function paymentBadges() {
  return `<div class="pay-badges" aria-label="Приймаємо до оплати">
    <img src="/img/visa.svg" alt="Visa" width="52" height="32" loading="lazy">
    <img src="/img/mastercard.svg" alt="Mastercard" width="52" height="32" loading="lazy">
  </div>`;
}

export function layout(site, { title, description, path, body, jsonLd = [], ogImage, ogType = 'website', noindex = false }) {
  const fullTitle = path === '/' ? `${site.brand.name} — ${site.brand.tagline}` : `${title} — ${site.brand.name}`;
  const canonical = absUrl(site, path);
  const s = site.seller;
  const nav = site.nav
    .map((n) => `<a href="${esc(n.url)}"${n.url === path ? ' aria-current="page"' : ''}>${esc(n.title)}</a>`)
    .join('');
  const footerNav = site.footerNav.map((n) => `<a href="${esc(n.url)}">${esc(n.title)}</a>`).join('');
  const socials = (s.socials || [])
    .filter((x) => /^https?:/.test(x.url))
    .map((x) => `<a href="${esc(x.url)}" rel="noopener" target="_blank">${esc(x.name)}</a>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="${esc(site.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description || site.brand.description)}">
<link rel="canonical" href="${esc(canonical)}">
${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${esc(site.brand.name)}">
<meta property="og:title" content="${esc(title || site.brand.name)}">
<meta property="og:description" content="${esc(description || site.brand.description)}">
<meta property="og:url" content="${esc(canonical)}">
${ogImage ? `<meta property="og:image" content="${esc(absUrl(site, ogImage))}">` : ''}
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Mulish:wght@400;600;700&family=Cormorant+Garamond:wght@400;500&display=swap">
<link rel="stylesheet" href="/styles.css?v=${site._buildId}">
${jsonLd.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body data-free-from="${esc(site.delivery.freeFrom || 0)}">
<a class="skip-link" href="#main">Перейти до вмісту</a>
<header class="site-header">
  <div class="container header-inner">
    <button class="nav-toggle" aria-label="Меню" aria-expanded="false" aria-controls="site-nav">${ICONS.menu}</button>
    <a class="logo" href="/" aria-label="${esc(site.brand.name)}: на головну">${logo(site)}</a>
    <nav id="site-nav" class="site-nav">${nav}</nav>
    <a class="header-phone" href="tel:${esc(site._phoneHref)}">${esc(s.phone)}</a>
    <a class="cart-link" href="/cart/" aria-label="Кошик">${ICONS.bag}<span class="cart-count" data-cart-count hidden>0</span></a>
  </div>
</header>
<main class="container main" id="main" tabindex="-1">
${body}
</main>
<footer class="site-footer">
  <div class="container footer-inner">
    <a href="/" class="footer-logo">${logo(site)}</a>
    <a class="footer-phone" href="tel:${esc(site._phoneHref)}">${esc(s.phone)}</a>
    <p class="footer-contacts"><a href="mailto:${esc(s.email)}">${esc(s.email)}</a><br>${esc(s.workingHours)}</p>
    <nav class="footer-nav">${footerNav}</nav>
    ${socials ? `<p class="footer-socials">${socials}</p>` : ''}
    <p class="footer-legal">${esc(s.legalName)} · РНОКПП / ЄДРПОУ ${esc(s.taxId)}<br>${esc(s.legalAddress)}</p>
    ${paymentBadges()}
    <p class="footer-copy">© ${new Date().getFullYear()} ${esc(site.brand.name)}. Ціни вказано в гривнях.</p>
  </div>
</footer>
<script src="/app.js?v=${site._buildId}" defer></script>
</body>
</html>
`;
}

const discount = (p) => (p.oldPrice && p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0);

function priceHtml(p, site) {
  const sale = p.oldPrice && p.oldPrice > p.price;
  return `<span class="price${sale ? ' is-sale' : ''}">${formatPrice(p.price, site)}</span>${
    sale ? ` <s class="old-price">${formatPrice(p.oldPrice, site)}</s>` : ''
  }`;
}

export function productCard(p, site, eager = false) {
  const img = p.images[0];
  const d = discount(p);
  return `<article class="card${p.available ? '' : ' is-out'}">
  <a href="/product/${p.id}/" class="card-img">${
    img ? picture(img, { alt: p.name, w: 600, h: 600, sizes: '(max-width: 640px) 50vw, (max-width: 960px) 33vw, 290px', imgAttrs: eager ? 'fetchpriority="high"' : 'loading="lazy"' }) : '<span class="no-img"></span>'
  }${p.badge ? `<span class="card-badge">${esc(p.badge)}</span>` : ''}${d ? `<span class="card-discount">−${d}%</span>` : ''}</a>
  <div class="card-body">
    <h3 class="card-title"><a href="/product/${p.id}/" title="${esc(p.name)}">${esc(p.name)}</a></h3>
    <div class="card-price">${priceHtml(p, site)}</div>
    ${
      p.available
        ? `<button class="card-buy" data-add-to-cart="${esc(p.id)}">У кошик</button>`
        : '<span class="card-out">Немає в наявності</span>'
    }
  </div>
</article>`;
}

const grid = (list, site, eagerCount = 0) => `<div class="grid">${list.map((p, i) => productCard(p, site, i < eagerCount)).join('\n')}</div>`;

export function categoryList(products) {
  const map = new Map();
  for (const p of products) if (p.category && !map.has(p.category)) map.set(p.category, p.images[0] || '');
  return [...map].map(([name, image]) => ({ name, image, url: categoryUrl(name) }));
}

export function homePage(site, products) {
  const h = site.home;
  // «Хіти» дублюють каталог, коли товарів мало, тому показуємо їх лише від 9 товарів
  const hits = products.length > 8 ? products.filter((p) => p.badge && p.available).slice(0, 8) : [];
  const cats = categoryList(products);

  return `<section class="hero${h.image ? '' : ' hero--noimg'}">
  <div class="hero-text">
    <p class="hero-kicker">${esc(h.kicker)}</p>
    <h1 class="hero-title">${esc(h.title)}</h1>
    <a class="btn-outline" href="#catalog">${esc(h.button)}</a>
  </div>
  <div class="hero-img">${h.image ? picture(h.image, { w: 800, h: 600, sizes: '(max-width: 760px) 100vw, 640px', imgAttrs: 'fetchpriority="high"' }) : ''}</div>
</section>

<ol class="benefits">
${h.benefits.map((b, i) => `  <li><span class="benefit-num">${i + 1}</span><span>${esc(b)}</span></li>`).join('\n')}
</ol>

<p class="catalog-link"><a href="#catalog">${ICONS.grid}<span>Каталог товарів</span></a></p>

${hits.length ? `<section class="section"><h2 class="section-title">Хіти</h2>${grid(hits, site)}</section>` : ''}

${cats.length ? `<section class="section"><h2 class="section-title">Популярні категорії</h2>
<div class="cats">${cats.map((c) => `<a class="cat" href="${c.url}">${c.image ? picture(c.image, { w: 300, h: 300, sizes: '200px', imgAttrs: 'loading="lazy"' }) : '<span class="no-img"></span>'}<span>${esc(c.name)}</span></a>`).join('')}</div>
</section>` : ''}

<section class="section" id="catalog">
<h2 class="section-title">Каталог</h2>
${products.length ? grid(products, site) : '<p class="empty">Товари скоро з’являться.</p>'}
</section>`;
}

export function categoryPage(site, name, products) {
  return `<nav class="breadcrumbs" aria-label="Навігація"><a href="/">Головна</a> / <span>${esc(name)}</span></nav>
<h1 class="page-title">${esc(name)} <span class="count">${products.length}</span></h1>
${grid(products, site, 4)}`;
}

export function productPage(site, p, related = []) {
  const d = discount(p);
  const gallery = p.images.length
    ? `<div class="gallery">
  <a href="${esc(p.images[0])}" target="_blank" rel="noopener" class="gallery-zoom" aria-label="Відкрити фото в повному розмірі">${picture(p.images[0], { alt: p.name, w: 900, h: 900, sizes: '(max-width: 860px) 100vw, 620px', imgAttrs: 'class="gallery-main" fetchpriority="high" data-gallery-main' })}${d ? `<span class="card-discount">−${d}%</span>` : ''}</a>
  ${
    p.images.length > 1
      ? `<div class="gallery-thumbs">${p.images
          .map((src, i) => {
            const v = imageVariants(src);
            const data = v ? ` data-avif="${srcset(v.avif)}" data-webp="${srcset(v.webp)}"` : '';
            return `<button type="button" data-gallery-thumb="${esc(src)}"${data}${i === 0 ? ' aria-current="true"' : ''}>${picture(src, { alt: `${p.name}, фото ${i + 1}`, w: 120, h: 120, sizes: '72px', imgAttrs: 'loading="lazy"' })}</button>`;
          })
          .join('')}</div>`
      : ''
  }
</div>`
    : '<div class="gallery"><span class="no-img"></span></div>';

  const crumbs = p.category
    ? `<a href="/">Головна</a> / <a href="${categoryUrl(p.category)}">${esc(p.category)}</a> / <span>${esc(p.name)}</span>`
    : `<a href="/">Головна</a> / <span>${esc(p.name)}</span>`;

  return `<nav class="breadcrumbs" aria-label="Навігація">${crumbs}</nav>
<div class="product">
  ${gallery}
  <div class="product-info">
    ${p.badge ? `<span class="product-badge">${esc(p.badge)}</span>` : ''}
    <h1>${esc(p.name)}</h1>
    <div class="product-price">${priceHtml(p, site)}</div>
    ${d ? `<p class="savings">Економія ${formatPrice(p.oldPrice - p.price, site)}</p>` : ''}
    <p class="stock ${p.available ? 'in' : 'out'}">${p.available ? 'В наявності' : 'Немає в наявності'}</p>
    ${
      p.available
        ? `<div class="buy-row">
      <div class="stepper">
        <button type="button" data-step="-1" aria-label="Менше">−</button>
        <input type="number" inputmode="numeric" min="1" max="99" value="1" data-qty-for="${esc(p.id)}" aria-label="Кількість">
        <button type="button" data-step="1" aria-label="Більше">+</button>
      </div>
      <button class="btn btn-buy" data-add-to-cart="${esc(p.id)}" data-go-cart>Купити</button>
      <button class="btn-outline" type="button" data-quick-open aria-expanded="false">Купити в один клік</button>
    </div>
    <form class="quick-order" data-quick-order="${esc(p.id)}" hidden novalidate>
      <p>Залиште ім'я та телефон, і ми передзвонимо, щоб оформити замовлення.</p>
      <label>Ім'я<input name="name" required autocomplete="name" maxlength="100"></label>
      <label>Телефон<input name="phone" type="tel" inputmode="tel" placeholder="+380 XX XXX XX XX" required autocomplete="tel" maxlength="20"></label>
      <input name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <label class="agree"><input type="checkbox" name="agree" required> <span>Погоджуюсь з <a href="/offer/" target="_blank">офертою</a> та <a href="/privacy/" target="_blank">політикою конфіденційності</a></span></label>
      <p class="form-error" data-form-error hidden></p>
      <button class="btn" type="submit">Замовити</button>
    </form>
    <div class="sticky-buy" aria-hidden="true">
      <span class="sticky-price">${formatPrice(p.price, site)}</span>
      <button class="btn" data-add-to-cart="${esc(p.id)}" data-go-cart tabindex="-1">Купити</button>
    </div>`
        : ''
    }
    <div class="product-desc">${descriptionToHtml(p.description)}</div>
    <ul class="product-terms">
      <li><a href="/delivery-payment/">Доставка</a>: відправка за ${esc(site.delivery.processingTime)}, по всій Україні.</li>
      <li><a href="/delivery-payment/">Оплата</a>: при отриманні, карткою Visa / Mastercard або на рахунок.</li>
      <li><a href="/returns/">Обмін та повернення</a>: протягом ${esc(site.returns.days)} днів.</li>
      <li>Питання? <a href="tel:${esc(site._phoneHref)}">${esc(site.seller.phone)}</a></li>
    </ul>
  </div>
</div>
${related.length ? `<section class="section"><h2 class="section-title">Вам також може сподобатися</h2>${grid(related, site)}</section>` : ''}`;
}

export function productJsonLd(site, p) {
  const url = absUrl(site, `/product/${p.id}/`);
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

export function breadcrumbJsonLd(site, items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: absUrl(site, url) })),
  };
}

export function organizationJsonLd(site) {
  const s = site.seller;
  return {
    '@context': 'https://schema.org',
    '@type': 'OnlineStore',
    name: site.brand.name,
    legalName: s.legalName,
    url: site.baseUrl,
    logo: absUrl(site, '/img/favicon.svg'),
    email: s.email,
    telephone: s.phone,
    address: { '@type': 'PostalAddress', streetAddress: s.legalAddress, addressCountry: 'UA' },
    sameAs: (s.socials || []).map((x) => x.url).filter((u) => /^https?:/.test(u)),
  };
}

export function cartPage(site) {
  return `<h1 class="page-title">Кошик</h1>
<div data-cart-root>
  <div class="empty-cart" data-cart-empty hidden>
    <p>Ваш кошик порожній.</p>
    <a class="btn" href="/#catalog">Перейти до каталогу</a>
  </div>
  <div data-cart-filled hidden>
    <ul class="cart-list" data-cart-items></ul>
    <div class="cart-summary">
      <a href="/#catalog" class="continue">← Продовжити покупки</a>
      <div>
        <p class="cart-total">Разом: <strong data-cart-total></strong></p>
        ${site.delivery.freeFrom ? '<p class="free-shipping" data-free-shipping></p>' : ''}
      </div>
    </div>

    <form class="checkout" data-checkout novalidate>
      <h2>Оформлення замовлення</h2>
      <div class="form-grid">
        <label>Ім'я та прізвище*<input name="name" required autocomplete="name" maxlength="100"></label>
        <label>Телефон*<input name="phone" type="tel" inputmode="tel" required autocomplete="tel" placeholder="+380 XX XXX XX XX" maxlength="20"></label>
        <label>Email<input name="email" type="email" autocomplete="email" maxlength="100"></label>
        <label>Місто*<input name="city" required autocomplete="address-level2" maxlength="100"></label>
        <label>Спосіб доставки*
          <select name="delivery" required>${site.delivery.methods.map((m) => `<option>${esc(m)}</option>`).join('')}</select>
        </label>
        <label>Відділення / адреса*<input name="address" required maxlength="200"></label>
        <label>Спосіб оплати*
          <select name="payment" required>${site.payment.methods.map((m) => `<option>${esc(m)}</option>`).join('')}</select>
        </label>
        <label class="full">Коментар<textarea name="comment" rows="3" maxlength="1000"></textarea></label>
        <label class="hp" aria-hidden="true">Не заповнюйте<input name="website" tabindex="-1" autocomplete="off"></label>
      </div>
      <label class="agree"><input type="checkbox" name="agree" required> <span>Я ознайомився(-лась) і погоджуюсь з <a href="/offer/" target="_blank">умовами публічної оферти</a> та <a href="/privacy/" target="_blank">політикою конфіденційності</a>.</span></label>
      <p class="form-error" data-form-error hidden></p>
      <button class="btn btn-wide" type="submit">Замовити на <span data-cart-total></span></button>
      <p class="muted small">Після оформлення ми зв'яжемося з вами для підтвердження. Оплату карткою можна здійснити за посиланням, яке ми надішлемо після підтвердження наявності.</p>
      <p class="checkout-help">Потрібна допомога з замовленням? <a href="tel:${esc(site._phoneHref)}">${esc(site.seller.phone)}</a></p>
    </form>
  </div>
</div>`;
}

export function thankYouPage(site) {
  return `<section class="info-page thanks">
<h1>Замовлення прийнято</h1>
<p>${esc(site.order.successMessage)}</p>
<p data-order-number></p>
<p><a class="btn" href="/">Повернутися до каталогу</a></p>
</section>`;
}

export function notFoundPage() {
  return `<section class="info-page">
<h1>Сторінку не знайдено</h1>
<p>Можливо, товар більше не продається або посилання застаріло.</p>
<p><a class="btn" href="/">До каталогу</a></p>
</section>`;
}
