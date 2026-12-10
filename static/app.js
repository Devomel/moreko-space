(() => {
  const KEY = 'cart.v1';
  const FREE_FROM = Number(document.body.dataset.freeFrom) || 0;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const write = (c) => { localStorage.setItem(KEY, JSON.stringify(c)); updateCount(); };
  const fmt = (n) => new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(n) + ' грн';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const clampQty = (v) => Math.max(1, Math.min(99, parseInt(v, 10) || 1));
  const PHONE_RE = /^\+?[\d\s()-]{9,20}$/;

  function updateCount() {
    const n = Object.values(read()).reduce((a, b) => a + b, 0);
    document.querySelectorAll('[data-cart-count]').forEach((el) => { el.textContent = n; el.hidden = n === 0; });
    document.querySelectorAll('.cart-link').forEach((a) => a.setAttribute('aria-label', n ? `Кошик, товарів: ${n}` : 'Кошик'));
  }

  // Повідомлення «Додано в кошик» з переходом до оформлення
  let toastTimer;
  function toast(html) {
    let el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.append(el);
    }
    el.innerHTML = html;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 4000);
  }

  // Мобільне меню: закривається по Esc і кліку поза ним
  const toggle = document.querySelector('.nav-toggle');
  const nav = document.getElementById('site-nav');
  const setMenu = (open) => { nav.classList.toggle('open', open); toggle.setAttribute('aria-expanded', open); };
  toggle?.addEventListener('click', (e) => { e.stopPropagation(); setMenu(!nav.classList.contains('open')); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav?.classList.contains('open')) { setMenu(false); toggle.focus(); } });
  document.addEventListener('click', (e) => { if (nav?.classList.contains('open') && !nav.contains(e.target)) setMenu(false); });

  // Галерея товару
  document.querySelectorAll('[data-gallery-thumb]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const main = document.querySelector('[data-gallery-main]');
      // Фото в <picture>: міняємо і AVIF-джерело, і WebP srcset, інакше браузер лишить старе
      const source = main.parentElement.querySelector('source[type="image/avif"]');
      if (source && btn.dataset.avif) source.srcset = btn.dataset.avif;
      if (btn.dataset.webp) main.srcset = btn.dataset.webp; else main.removeAttribute('srcset');
      main.src = btn.dataset.galleryThumb;
      main.closest('a')?.setAttribute('href', btn.dataset.galleryThumb);
      document.querySelectorAll('[data-gallery-thumb]').forEach((b) => b.removeAttribute('aria-current'));
      btn.setAttribute('aria-current', 'true');
    }),
  );

  // Кнопки − / + біля кількості
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    const input = b.parentElement.querySelector('input');
    input.value = clampQty(Number(input.value) + Number(b.dataset.step));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });

  // Додати в кошик
  document.querySelectorAll('[data-add-to-cart]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const id = btn.dataset.addToCart;
      const qtyInput = document.querySelector(`[data-qty-for="${CSS.escape(id)}"]`);
      const qty = clampQty(qtyInput?.value);
      const cart = read();
      cart[id] = Math.min(99, (cart[id] || 0) + qty);
      write(cart);
      if (btn.hasAttribute('data-go-cart')) { location.href = '/cart/'; return; }
      const name = btn.closest('.card')?.querySelector('.card-title')?.textContent.trim() || 'Товар';
      toast(`<span>«${esc(name)}» додано в кошик</span><a class="btn btn-small" href="/cart/">Оформити</a>`);
      btn.classList.add('added');
      btn.textContent = 'В кошику ✓';
      setTimeout(() => { btn.classList.remove('added'); btn.textContent = 'У кошик'; }, 2000);
    }),
  );

  // Помилки під полями форми
  function validate(form) {
    let first = null;
    form.querySelectorAll('input, select, textarea').forEach((el) => {
      if (el.closest('.hp')) return;
      el.classList.add('touched');
      if (el.type === 'tel' && el.value && !PHONE_RE.test(el.value.trim())) el.setCustomValidity('Вкажіть номер у форматі +380 XX XXX XX XX');
      else el.setCustomValidity('');
      const holder = el.closest('label') || el.parentElement;
      let msg = holder.querySelector(':scope > .field-error');
      if (!el.validity.valid) {
        if (!msg) { msg = document.createElement('span'); msg.className = 'field-error'; holder.append(msg); }
        msg.textContent = el.type === 'checkbox' ? 'Потрібна ваша згода' : el.validity.valueMissing ? 'Заповніть це поле' : el.validationMessage;
        first ||= el;
      } else msg?.remove();
    });
    if (first) first.focus();
    return !first;
  }

  async function submitOrder(form, data) {
    const errorEl = form.querySelector('[data-form-error]');
    const btn = form.querySelector('[type="submit"]');
    errorEl.hidden = true;
    btn.disabled = true;
    btn.classList.add('loading');
    try {
      const res = await fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'Помилка сервера');
      return json;
    } catch (err) {
      errorEl.textContent = `Не вдалося надіслати замовлення: ${err.message}. Спробуйте ще раз або зателефонуйте нам.`;
      errorEl.hidden = false;
      btn.disabled = false;
      btn.classList.remove('loading');
      return null;
    }
  }

  // Сторінка кошика
  const root = document.querySelector('[data-cart-root]');
  if (root) initCart(root);

  async function initCart(root) {
    const products = await fetch('/products.json').then((r) => r.json());
    const byId = Object.fromEntries(products.map((p) => [p.id, p]));
    const form = root.querySelector('[data-checkout]');

    function render() {
      const cart = read();
      for (const id of Object.keys(cart)) if (!byId[id] || !byId[id].available) delete cart[id];
      write(cart);
      const ids = Object.keys(cart);
      root.querySelector('[data-cart-empty]').hidden = ids.length > 0;
      root.querySelector('[data-cart-filled]').hidden = ids.length === 0;
      let total = 0;
      root.querySelector('[data-cart-items]').innerHTML = ids.map((id) => {
        const p = byId[id];
        const sum = p.price * cart[id];
        total += sum;
        return `<li class="cart-row">
          <a class="cart-thumb" href="${p.url}">${p.image ? `<img src="${esc(p.image)}" alt="" width="80" height="80">` : ''}</a>
          <div class="cart-info">
            <a class="cart-name" href="${p.url}">${esc(p.name)}</a>
            <span class="muted small">${fmt(p.price)} за шт.</span>
          </div>
          <div class="stepper">
            <button type="button" data-step="-1" aria-label="Менше">−</button>
            <input type="number" inputmode="numeric" min="1" max="99" value="${cart[id]}" data-qty="${esc(id)}" aria-label="Кількість: ${esc(p.name)}">
            <button type="button" data-step="1" aria-label="Більше">+</button>
          </div>
          <strong class="cart-sum">${fmt(sum)}</strong>
          <button type="button" class="remove" data-remove="${esc(id)}" aria-label="Видалити ${esc(p.name)}">×</button>
        </li>`;
      }).join('');
      root.querySelectorAll('[data-cart-total]').forEach((el) => (el.textContent = fmt(total)));
      const free = root.querySelector('[data-free-shipping]');
      if (free && FREE_FROM) {
        const left = FREE_FROM - total;
        free.innerHTML = left > 0
          ? `До безкоштовної доставки залишилось <strong>${fmt(left)}</strong><span class="bar"><span style="width:${Math.min(100, (total / FREE_FROM) * 100)}%"></span></span>`
          : '<strong>Доставка безкоштовна</strong> 🎉';
      }
    }

    root.addEventListener('change', (e) => {
      const id = e.target.dataset.qty;
      if (!id) return;
      const cart = read();
      cart[id] = clampQty(e.target.value);
      write(cart); render();
    });
    root.addEventListener('click', (e) => {
      const id = e.target.closest('[data-remove]')?.dataset.remove;
      if (!id) return;
      const cart = read(); delete cart[id]; write(cart); render();
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!validate(form)) return;
      const data = Object.fromEntries(new FormData(form));
      data.items = Object.entries(read()).map(([id, qty]) => ({ id, qty }));
      const json = await submitOrder(form, data);
      if (!json) return;
      localStorage.removeItem(KEY);
      location.href = '/thanks/?n=' + encodeURIComponent(json.orderId);
    });
    form.addEventListener('input', (e) => { if (e.target.classList.contains('touched')) validate(form); });

    render();
  }

  // Покупка в один клік: лише ім'я та телефон
  document.querySelector('[data-quick-open]')?.addEventListener('click', (e) => {
    const f = document.querySelector('[data-quick-order]');
    f.hidden = !f.hidden;
    e.currentTarget.setAttribute('aria-expanded', !f.hidden);
    if (!f.hidden) f.querySelector('input').focus();
  });
  document.querySelectorAll('[data-quick-order]').forEach((form) =>
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!validate(form)) return;
      const id = form.dataset.quickOrder;
      const qty = clampQty(document.querySelector(`[data-qty-for="${CSS.escape(id)}"]`)?.value);
      const json = await submitOrder(form, { ...Object.fromEntries(new FormData(form)), quick: true, items: [{ id, qty }] });
      if (json) location.href = '/thanks/?n=' + encodeURIComponent(json.orderId);
    }),
  );

  // Липка панель «Купити» на мобільному: з'являється, коли основна кнопка пішла з екрана
  const buyRow = document.querySelector('.buy-row');
  const sticky = document.querySelector('.sticky-buy');
  if (buyRow && sticky && 'IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => sticky.classList.toggle('show', !en.isIntersecting && en.boundingClientRect.top < 0)).observe(buyRow);
  }

  const header = document.querySelector('.site-header');
  const onScroll = () => header?.classList.toggle('scrolled', scrollY > 4);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const num = document.querySelector('[data-order-number]');
  const n = new URLSearchParams(location.search).get('n');
  if (num && n) num.textContent = 'Номер замовлення: ' + n;

  updateCount();
})();
