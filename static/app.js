(() => {
  const KEY = 'cart.v1';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const write = (c) => { localStorage.setItem(KEY, JSON.stringify(c)); updateCount(); };
  const fmt = (n) => new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(n) + ' грн';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function updateCount() {
    const n = Object.values(read()).reduce((a, b) => a + b, 0);
    document.querySelectorAll('[data-cart-count]').forEach((el) => { el.textContent = n; el.hidden = n === 0; });
  }

  // Мобільне меню
  const toggle = document.querySelector('.nav-toggle');
  toggle?.addEventListener('click', () => {
    const nav = document.getElementById('site-nav');
    const open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', open);
  });

  // Галерея товару
  document.querySelectorAll('[data-gallery-thumb]').forEach((btn) =>
    btn.addEventListener('click', () => {
      document.querySelector('[data-gallery-main]').src = btn.dataset.galleryThumb;
      document.querySelectorAll('[data-gallery-thumb]').forEach((b) => b.removeAttribute('aria-current'));
      btn.setAttribute('aria-current', 'true');
    }),
  );

  // Додати в кошик
  document.querySelectorAll('[data-add-to-cart]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const id = btn.dataset.addToCart;
      const qtyInput = document.querySelector(`[data-qty-for="${CSS.escape(id)}"]`);
      const qty = Math.max(1, Math.min(99, parseInt(qtyInput?.value, 10) || 1));
      const cart = read();
      cart[id] = Math.min(99, (cart[id] || 0) + qty);
      write(cart);
      if (btn.hasAttribute('data-go-cart')) { location.href = '/cart/'; return; }
      const text = btn.textContent;
      btn.textContent = 'Додано ✓';
      btn.classList.add('added');
      setTimeout(() => { btn.textContent = text; btn.classList.remove('added'); }, 1500);
    }),
  );

  // Сторінка кошика
  const root = document.querySelector('[data-cart-root]');
  if (root) initCart(root);

  async function initCart(root) {
    const products = await fetch('/products.json').then((r) => r.json());
    const byId = Object.fromEntries(products.map((p) => [p.id, p]));

    function render() {
      const cart = read();
      // Прибираємо товари, яких більше немає або немає в наявності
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
        return `<tr>
          <td><a class="cart-item" href="${p.url}">${p.image ? `<img src="${esc(p.image)}" alt="">` : ''}<span>${esc(p.name)}</span></a></td>
          <td>${fmt(p.price)}</td>
          <td><input type="number" min="1" max="99" value="${cart[id]}" data-qty="${esc(id)}" aria-label="Кількість"></td>
          <td><strong>${fmt(sum)}</strong></td>
          <td><button class="remove" data-remove="${esc(id)}" aria-label="Видалити">×</button></td>
        </tr>`;
      }).join('');
      root.querySelector('[data-cart-total]').textContent = fmt(total);
    }

    root.addEventListener('change', (e) => {
      const id = e.target.dataset.qty;
      if (!id) return;
      const cart = read();
      cart[id] = Math.max(1, Math.min(99, parseInt(e.target.value, 10) || 1));
      write(cart); render();
    });
    root.addEventListener('click', (e) => {
      const id = e.target.dataset.remove;
      if (!id) return;
      const cart = read(); delete cart[id]; write(cart); render();
    });

    const form = root.querySelector('[data-checkout]');
    const errorEl = root.querySelector('[data-form-error]');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      form.querySelectorAll('input, select, textarea').forEach((el) => el.classList.add('touched'));
      errorEl.hidden = true;
      if (!form.checkValidity()) {
        errorEl.textContent = form.agree.checked
          ? 'Заповніть, будь ласка, обов\'язкові поля.'
          : 'Потрібно погодитися з умовами публічної оферти.';
        errorEl.hidden = false;
        return;
      }
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      const data = Object.fromEntries(new FormData(form));
      data.items = Object.entries(read()).map(([id, qty]) => ({ id, qty }));
      try {
        const res = await fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.ok) throw new Error(json.error || 'Помилка сервера');
        localStorage.removeItem(KEY);
        location.href = '/thanks/?n=' + encodeURIComponent(json.orderId);
      } catch (err) {
        errorEl.textContent = 'Не вдалося надіслати замовлення: ' + err.message + '. Спробуйте ще раз або зателефонуйте нам.';
        errorEl.hidden = false;
        btn.disabled = false;
      }
    });

    render();
  }

  // Покупка в один клік: лише ім'я та телефон
  document.querySelector('[data-quick-open]')?.addEventListener('click', () => {
    const f = document.querySelector('[data-quick-order]');
    f.hidden = !f.hidden;
    if (!f.hidden) f.name.focus();
  });
  document.querySelectorAll('[data-quick-order]').forEach((form) =>
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorEl = form.querySelector('[data-form-error]');
      form.querySelectorAll('input').forEach((el) => el.classList.add('touched'));
      errorEl.hidden = true;
      if (!form.checkValidity()) {
        errorEl.textContent = form.agree.checked ? 'Вкажіть ім\'я та телефон.' : 'Потрібно погодитися з умовами оферти.';
        errorEl.hidden = false;
        return;
      }
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      const id = form.dataset.quickOrder;
      const qty = parseInt(document.querySelector(`[data-qty-for="${CSS.escape(id)}"]`)?.value, 10) || 1;
      const data = { ...Object.fromEntries(new FormData(form)), quick: true, items: [{ id, qty }] };
      try {
        const res = await fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.ok) throw new Error(json.error || 'Помилка сервера');
        location.href = '/thanks/?n=' + encodeURIComponent(json.orderId);
      } catch (err) {
        errorEl.textContent = 'Не вдалося надіслати: ' + err.message + '.';
        errorEl.hidden = false;
        btn.disabled = false;
      }
    }),
  );

  const header = document.querySelector('.site-header');
  const onScroll = () => header?.classList.toggle('scrolled', scrollY > 4);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const num = document.querySelector('[data-order-number]');
  const n = new URLSearchParams(location.search).get('n');
  if (num && n) num.textContent = 'Номер замовлення: ' + n;

  updateCount();
})();
