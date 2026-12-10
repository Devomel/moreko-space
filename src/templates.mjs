export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const formatPrice = (n, site) =>
  `${new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(n)}\u00a0${site.currencyLabel}`;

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

const absUrl = (site, p) => (/^https?:/.test(p) ? p : site.baseUrl.replace(/\/$/, '') + p);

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
  const footerNav = site.footerNav.map((n) => `<li><a href="${esc(n.url)}">${esc(n.title)}</a></li>`).join('');
  const socials = (s.socials || [])
    .filter((x) => /^https?:/.test(x.url))
    .map((x) => `<a href="${esc(x.url)}" rel="noopener" target="_blank">${esc(x.name)}</a>`)
    .join(' · ');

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
<link rel="stylesheet" href="/styles.css?v=${site._buildId}">
${jsonLd.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body>
<header class="site-header">
  <div class="container header-inner">
    <a class="logo" href="/"><img src="${esc(site.brand.logo)}" alt="${esc(site.brand.name)}" height="36"></a>
    <button class="nav-toggle" aria-label="Меню" aria-expanded="false" aria-controls="site-nav">☰</button>
    <nav id="site-nav" class="site-nav">${nav}</nav>
    <a class="cart-link" href="/cart/" aria-label="Кошик">Кошик <span class="cart-count" data-cart-count hidden>0</span></a>
  </div>
</header>
<main class="container main">
${body}
</main>
<footer class="site-footer">
  <div class="container footer-grid">
    <div>
      <img src="${esc(site.brand.logo)}" alt="${esc(site.brand.name)}" height="32" class="footer-logo">
      <p>${esc(site.brand.tagline)}</p>
      ${socials ? `<p>${socials}</p>` : ''}
    </div>
    <div>
      <h3>Покупцям</h3>
      <ul>${footerNav}</ul>
    </div>
    <div>
      <h3>Контакти</h3>
      <p><a href="tel:${esc(site._phoneHref)}">${esc(s.phone)}</a><br>
      <a href="mailto:${esc(s.email)}">${esc(s.email)}</a><br>
      ${esc(s.workingHours)}</p>
      <p class="muted small">${esc(s.legalName)}<br>РНОКПП / ЄДРПОУ ${esc(s.taxId)}<br>${esc(s.legalAddress)}</p>
    </div>
  </div>
  <div class="container footer-bottom">
    <span>© ${new Date().getFullYear()} ${esc(site.brand.name)}. Ціни вказано в гривнях.</span>
    ${paymentBadges()}
  </div>
</footer>
<script src="/app.js?v=${site._buildId}" defer></script>
</body>
</html>
`;
}

function priceHtml(p, site) {
  return `<span class="price">${formatPrice(p.price, site)}</span>${
    p.oldPrice && p.oldPrice > p.price ? ` <s class="old-price">${formatPrice(p.oldPrice, site)}</s>` : ''
  }`;
}

export function productCard(p, site) {
  const img = p.images[0];
  return `<article class="card${p.available ? '' : ' is-out'}">
  <a href="/product/${p.id}/" class="card-img">${
    img ? `<img src="${esc(img)}" alt="${esc(p.name)}" loading="lazy" width="600" height="600">` : '<span class="no-img"></span>'
  }</a>
  <div class="card-body">
    <h2 class="card-title"><a href="/product/${p.id}/">${esc(p.name)}</a></h2>
    <div class="card-price">${priceHtml(p, site)}</div>
    ${
      p.available
        ? `<button class="btn btn-small" data-add-to-cart="${esc(p.id)}">У кошик</button>`
        : '<span class="badge">Немає в наявності</span>'
    }
  </div>
</article>`;
}

export function homePage(site, products) {
  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))];
  const grid = (list) => `<div class="grid">${list.map((p) => productCard(p, site)).join('\n')}</div>`;
  const catalog =
    categories.length > 1
      ? categories
          .map((c) => `<section class="category"><h2 class="section-title">${esc(c)}</h2>${grid(products.filter((p) => p.category === c))}</section>`)
          .join('\n') + (products.some((p) => !p.category) ? grid(products.filter((p) => !p.category)) : '')
      : grid(products);

  return `<section class="hero">
  <h1>${esc(site.brand.name)}</h1>
  <p class="lead">${esc(site.brand.tagline)}</p>
  <p>${esc(site.brand.description)}</p>
</section>
<section id="catalog" aria-label="Каталог">
${products.length ? catalog : '<p class="empty">Товари скоро з’являться.</p>'}
</section>
<section class="usp">
  <div><strong>Доставка по Україні</strong><span>Нова пошта, Укрпошта. Відправка за ${esc(site.delivery.processingTime)}.</span></div>
  <div><strong>Безпечна оплата</strong><span>Visa / Mastercard, оплата на рахунок або при отриманні.</span></div>
  <div><strong>Повернення ${esc(site.returns.days)} днів</strong><span>Відповідно до Закону «Про захист прав споживачів».</span></div>
</section>`;
}

export function productPage(site, p) {
  const gallery = p.images.length
    ? `<div class="gallery">
  <img class="gallery-main" src="${esc(p.images[0])}" alt="${esc(p.name)}" width="900" height="900" data-gallery-main>
  ${
    p.images.length > 1
      ? `<div class="gallery-thumbs">${p.images
          .map((src, i) => `<button type="button" data-gallery-thumb="${esc(src)}"${i === 0 ? ' aria-current="true"' : ''}><img src="${esc(src)}" alt="${esc(p.name)}, фото ${i + 1}" loading="lazy" width="120" height="120"></button>`)
          .join('')}</div>`
      : ''
  }
</div>`
    : '<div class="gallery"><span class="no-img"></span></div>';

  return `<nav class="breadcrumbs" aria-label="Навігація"><a href="/">Каталог</a> / <span>${esc(p.name)}</span></nav>
<div class="product">
  ${gallery}
  <div class="product-info">
    <h1>${esc(p.name)}</h1>
    <div class="product-price">${priceHtml(p, site)}</div>
    <p class="stock ${p.available ? 'in' : 'out'}">${p.available ? 'В наявності' : 'Немає в наявності'}</p>
    ${
      p.available
        ? `<div class="buy-row">
      <label class="qty"><span class="sr-only">Кількість</span><input type="number" min="1" max="99" value="1" data-qty-for="${esc(p.id)}"></label>
      <button class="btn" data-add-to-cart="${esc(p.id)}" data-go-cart>Купити</button>
    </div>`
        : ''
    }
    <div class="product-desc">${descriptionToHtml(p.description)}</div>
    <ul class="product-terms">
      <li><a href="/delivery-payment/">Доставка</a>: ${esc(site.delivery.processingTime)} на відправку, по всій Україні.</li>
      <li><a href="/delivery-payment/">Оплата</a>: Visa / Mastercard, на рахунок або при отриманні.</li>
      <li><a href="/returns/">Повернення</a>: протягом ${esc(site.returns.days)} днів.</li>
    </ul>
  </div>
</div>`;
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

export function organizationJsonLd(site) {
  const s = site.seller;
  return {
    '@context': 'https://schema.org',
    '@type': 'OnlineStore',
    name: site.brand.name,
    legalName: s.legalName,
    url: site.baseUrl,
    logo: absUrl(site, site.brand.logo),
    email: s.email,
    telephone: s.phone,
    address: { '@type': 'PostalAddress', streetAddress: s.legalAddress, addressCountry: 'UA' },
    sameAs: (s.socials || []).map((x) => x.url).filter((u) => /^https?:/.test(u)),
  };
}

export function cartPage(site) {
  return `<h1>Кошик</h1>
<div data-cart-root>
  <p class="empty" data-cart-empty hidden>Кошик порожній. <a href="/">Перейти до каталогу</a></p>
  <div data-cart-filled hidden>
    <table class="cart-table">
      <thead><tr><th>Товар</th><th>Ціна</th><th>Кількість</th><th>Сума</th><th></th></tr></thead>
      <tbody data-cart-items></tbody>
    </table>
    <p class="cart-total">Разом: <strong data-cart-total></strong></p>

    <form class="checkout" data-checkout novalidate>
      <h2>Оформлення замовлення</h2>
      <div class="form-grid">
        <label>Ім'я та прізвище*<input name="name" required autocomplete="name" maxlength="100"></label>
        <label>Телефон*<input name="phone" type="tel" required autocomplete="tel" placeholder="+380" maxlength="20"></label>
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
      <button class="btn" type="submit">Підтвердити замовлення</button>
      <p class="muted small">Після оформлення ми зв'яжемося з вами для підтвердження. Оплату карткою можна здійснити за посиланням, яке ми надішлемо після підтвердження наявності.</p>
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
