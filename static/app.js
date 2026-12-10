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

  // Мобільне меню (виїжджає зліва): закривається хрестиком, по Esc і кліку на затемнення
  const toggle = document.querySelector('.nav-toggle');
  const drawer = document.getElementById('site-nav');
  const setMenu = (open) => {
    if (!drawer) return;
    drawer.hidden = !open;
    toggle?.setAttribute('aria-expanded', open);
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) drawer.querySelector('[data-drawer-close]')?.focus(); else toggle?.focus();
  };
  toggle?.addEventListener('click', () => setMenu(true));
  drawer?.addEventListener('click', (e) => { if (e.target === drawer || e.target.closest('[data-drawer-close]')) setMenu(false); });

  // Випадне меню «Каталог»
  const catmenu = document.querySelector('[data-catmenu]');
  const catBtn = catmenu?.querySelector('button');
  const catPanel = catmenu?.querySelector('.catmenu-panel');
  const setCat = (open) => { if (!catPanel) return; catPanel.hidden = !open; catBtn.setAttribute('aria-expanded', open); };
  catBtn?.addEventListener('click', (e) => { e.stopPropagation(); setCat(catPanel.hidden); });
  document.addEventListener('click', (e) => { if (catPanel && !catPanel.hidden && !catmenu.contains(e.target)) setCat(false); });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (drawer && !drawer.hidden) setMenu(false);
    if (catPanel && !catPanel.hidden) { setCat(false); catBtn.focus(); }
    hideResults();
  });

  // Дані товарів для пошуку й кошика: завантажуються один раз
  let productsPromise;
  const loadProducts = () => (productsPromise ||= fetch('/products.json').then((r) => r.json()));
  const norm = (s) => String(s).toLowerCase().replace(/[’'ʼ`"«»“”]/g, '').replace(/ё/g, 'е');

  // Пошук у шапці з підказками
  const searchForm = document.querySelector('[data-search]');
  const searchInput = searchForm?.querySelector('input');
  const results = searchForm?.querySelector('[data-search-results]');
  function hideResults() { if (results) results.hidden = true; }
  document.querySelector('[data-search-toggle]')?.addEventListener('click', () => {
    searchForm.classList.toggle('open');
    if (searchForm.classList.contains('open')) searchInput.focus();
  });
  searchInput?.addEventListener('focus', loadProducts, { once: true });
  searchInput?.addEventListener('input', async () => {
    const q = norm(searchInput.value.trim());
    if (q.length < 2) return hideResults();
    const words = q.split(/\s+/);
    const found = (await loadProducts()).filter((p) => words.every((w) => norm(p.name).includes(w)));
    results.innerHTML = found.length
      ? found.slice(0, 6).map((p) => `<a href="${p.url}">${p.image ? `<img src="${esc(p.image)}" alt="" width="48" height="48">` : '<span></span>'}<span>${esc(p.name)}</span><b>${fmt(p.price)}</b></a>`).join('') +
        `<a class="search-all" href="/catalog/?q=${encodeURIComponent(searchInput.value.trim())}">Усі результати (${found.length})</a>`
      : '<p>Нічого не знайдено</p>';
    results.hidden = false;
  });
  document.addEventListener('click', (e) => { if (searchForm && !searchForm.contains(e.target)) hideResults(); });

  // Стрічки товарів зі стрілками
  document.querySelectorAll('[data-rail]').forEach((rail) => {
    const track = rail.querySelector('.rail-track');
    const prev = rail.querySelector('[data-rail-prev]');
    const next = rail.querySelector('[data-rail-next]');
    const update = () => {
      const max = track.scrollWidth - track.clientWidth - 2;
      prev.hidden = next.hidden = max <= 0;
      prev.disabled = track.scrollLeft <= 2;
      next.disabled = track.scrollLeft >= max;
    };
    prev.addEventListener('click', () => track.scrollBy({ left: -track.clientWidth * 0.9, behavior: 'smooth' }));
    next.addEventListener('click', () => track.scrollBy({ left: track.clientWidth * 0.9, behavior: 'smooth' }));
    track.addEventListener('scroll', update, { passive: true });
    addEventListener('resize', update);
    update();
  });

  // Каталог: сортування й фільтр за ?q=
  const gridEl = document.querySelector('[data-grid]');
  const sortSel = document.querySelector('[data-sort]');
  sortSel?.addEventListener('change', () => {
    const cards = [...gridEl.children];
    const num = (el, k) => Number(el.dataset[k]) || 0;
    const by = {
      order: (a, b) => num(a, 'order') - num(b, 'order'),
      'price-asc': (a, b) => num(a, 'price') - num(b, 'price'),
      'price-desc': (a, b) => num(b, 'price') - num(a, 'price'),
      discount: (a, b) => num(b, 'discount') - num(a, 'discount'),
    }[sortSel.value];
    cards.sort(by).forEach((c) => gridEl.append(c));
  });
  const qParam = new URLSearchParams(location.search).get('q');
  const note = document.querySelector('[data-search-note]');
  if (gridEl && note && qParam) {
    const words = norm(qParam.trim()).split(/\s+/).filter(Boolean);
    let n = 0;
    [...gridEl.children].forEach((c) => { const ok = words.every((w) => c.dataset.name.includes(w)); c.hidden = !ok; n += ok; });
    note.textContent = `Результати пошуку «${qParam}»`;
    note.hidden = false;
    document.querySelector('[data-count]').textContent = `Знайдено: ${n}`;
    document.querySelector('[data-search-empty]').hidden = n > 0;
    if (searchInput) searchInput.value = qParam;
  }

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
      setTimeout(() => btn.classList.remove('added'), 1500);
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
    const products = await loadProducts();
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
