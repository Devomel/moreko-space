(() => {
  const KEY = 'cart.v1';
  // Мова сторінки: українська в корені, російська під /ru/. Кошик спільний для обох версій.
  const LANG = document.documentElement.lang === 'ru' ? 'ru' : 'uk';
  const P = LANG === 'ru' ? '/ru' : '';
  const RU = {
    'Кошик': 'Корзина', 'Кошик, товарів: {n}': 'Корзина, товаров: {n}', 'Усі результати ({n})': 'Все результаты ({n})',
    'Нічого не знайдено': 'Ничего не найдено', 'Результати пошуку «{q}»': 'Результаты поиска «{q}»', 'Знайдено: {n}': 'Найдено: {n}',
    'Товар': 'Товар', '«{name}» додано в кошик': '«{name}» добавлен в корзину', 'Оформити': 'Оформить',
    'Вкажіть номер у форматі +380 XX XXX XX XX': 'Укажите номер в формате +380 XX XXX XX XX', 'Потрібна ваша згода': 'Нужно ваше согласие',
    'Заповніть це поле': 'Заполните это поле', 'Помилка сервера': 'Ошибка сервера',
    'Не вдалося надіслати замовлення: {e}. Спробуйте ще раз або зателефонуйте нам.': 'Не удалось отправить заказ: {e}. Попробуйте ещё раз или позвоните нам.',
    'Колір': 'Цвет', 'за шт.': 'за шт.', 'Менше': 'Меньше', 'Більше': 'Больше', 'Кількість': 'Количество', 'Видалити': 'Удалить',
    'До безкоштовної доставки залишилось': 'До бесплатной доставки осталось', 'Доставка безкоштовна': 'Доставка бесплатная',
    'Не вдалося завантажити, введіть вручну': 'Не удалось загрузить, введите вручную', 'обл.': 'обл.', 'поштомат': 'почтомат',
    'Відділення або поштомат*': 'Отделение или почтомат*', 'Адреса доставки (вулиця, будинок, квартира)*': 'Адрес доставки (улица, дом, квартира)*',
    'Відділення*': 'Отделение*', 'Номер відділення або вулиця': 'Номер отделения или улица', 'Почніть вводити назву': 'Начните вводить название',
    'Номер замовлення: {n}': 'Номер заказа: {n}',
  };
  const T = (s, vars) => {
    const r = LANG === 'ru' && RU[s] ? RU[s] : s;
    return vars ? r.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : r;
  };
  const FREE_FROM = Number(document.body.dataset.freeFrom) || 0;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const write = (c) => { localStorage.setItem(KEY, JSON.stringify(c)); updateCount(); };
  const fmt = (n) => new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 }).format(n) + ' грн';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const clampQty = (v) => Math.max(1, Math.min(99, parseInt(v, 10) || 1));
  const PHONE_RE = /^\+?[\d\s()-]{9,20}$/;
  // Ключ у кошику: «id» або «id|Колір», щоб різні кольори одного товару були окремими рядками
  const cartKey = (id, color) => (color ? `${id}|${color}` : id);
  const parseKey = (k) => { const i = k.indexOf('|'); return i < 0 ? { id: k, color: '' } : { id: k.slice(0, i), color: k.slice(i + 1) }; };
  // Обраний колір на сторінці товару
  const pickedColor = (id) => document.querySelector(`[data-colors-for="${CSS.escape(id)}"] input:checked`)?.value || '';

  function updateCount() {
    const n = Object.values(read()).reduce((a, b) => a + b, 0);
    document.querySelectorAll('[data-cart-count]').forEach((el) => { el.textContent = n; el.hidden = n === 0; });
    document.querySelectorAll('.cart-link').forEach((a) => a.setAttribute('aria-label', n ? T('Кошик, товарів: {n}', { n }) : T('Кошик')));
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
  const loadProducts = () => (productsPromise ||= fetch(P + '/products.json').then((r) => r.json()));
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
        `<a class="search-all" href="${P}/catalog/?q=${encodeURIComponent(searchInput.value.trim())}">${T('Усі результати ({n})', { n: found.length })}</a>`
      : `<p>${T('Нічого не знайдено')}</p>`;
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
    note.textContent = T('Результати пошуку «{q}»', { q: qParam });
    note.hidden = false;
    document.querySelector('[data-count]').textContent = T('Знайдено: {n}', { n });
    document.querySelector('[data-search-empty]').hidden = n > 0;
    if (searchInput) searchInput.value = qParam;
  }

  // Галерея товару
  function showPhoto(btn) {
      const main = document.querySelector('[data-gallery-main]');
      // Фото в <picture>: міняємо і AVIF-джерело, і WebP srcset, інакше браузер лишить старе
      const source = main.parentElement.querySelector('source[type="image/avif"]');
      if (source && btn.dataset.avif) source.srcset = btn.dataset.avif;
      if (btn.dataset.webp) main.srcset = btn.dataset.webp; else main.removeAttribute('srcset');
      main.src = btn.dataset.galleryThumb;
      main.closest('a')?.setAttribute('href', btn.dataset.galleryThumb);
      document.querySelectorAll('[data-gallery-thumb]').forEach((b) => b.removeAttribute('aria-current'));
      btn.setAttribute('aria-current', 'true');
  }
  const colorsBox = document.querySelector('[data-colors-for]');
  // Підпис кольору й артикул вибраного кольору
  const showColor = (radio) => {
    const el = colorsBox?.querySelector('[data-color-name]');
    if (el) el.textContent = radio.dataset.label || radio.value;
    const art = document.querySelector('[data-article]');
    if (art && radio.dataset.articleValue) art.textContent = radio.dataset.articleValue;
  };
  document.querySelectorAll('[data-gallery-thumb]').forEach((btn) =>
    btn.addEventListener('click', () => {
      showPhoto(btn);
      // Фото певного кольору: перемикаємо й вибір кольору
      const radio = btn.dataset.color && [...(colorsBox?.querySelectorAll('input') || [])].find((r) => r.value === btn.dataset.color);
      if (radio && !radio.checked) { radio.checked = true; showColor(radio); }
    }),
  );
  // Вибір кольору: міняємо підпис і головне фото
  colorsBox?.addEventListener('change', (e) => {
    const r = e.target;
    showColor(r);
    const thumb = r.dataset.img && document.querySelector(`[data-gallery-thumb][data-index="${r.dataset.img}"]`);
    if (thumb) showPhoto(thumb);
  });
  // Посилання з фіду на конкретний колір: /product/<id>/?color=Чорний
  const wanted = new URLSearchParams(location.search).get('color');
  const wantedRadio = wanted && [...(colorsBox?.querySelectorAll('input') || [])].find((r) => r.value === wanted);
  if (wantedRadio && !wantedRadio.checked) {
    wantedRadio.checked = true;
    wantedRadio.dispatchEvent(new Event('change', { bubbles: true }));
  }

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
      const key = cartKey(id, pickedColor(id) || btn.dataset.color || '');
      const cart = read();
      cart[key] = Math.min(99, (cart[key] || 0) + qty);
      write(cart);
      if (btn.hasAttribute('data-go-cart')) { location.href = P + '/cart/'; return; }
      const name = btn.closest('.card')?.querySelector('.card-title')?.textContent.trim() || T('Товар');
      toast(`<span>${esc(T('«{name}» додано в кошик', { name }))}</span><a class="btn btn-small" href="${P}/cart/">${T('Оформити')}</a>`);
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
      if (el.type === 'tel' && el.value && !PHONE_RE.test(el.value.trim())) el.setCustomValidity(T('Вкажіть номер у форматі +380 XX XXX XX XX'));
      else el.setCustomValidity('');
      const holder = el.closest('label') || el.parentElement;
      let msg = holder.querySelector(':scope > .field-error');
      if (!el.validity.valid) {
        if (!msg) { msg = document.createElement('span'); msg.className = 'field-error'; holder.append(msg); }
        msg.textContent = el.type === 'checkbox' ? T('Потрібна ваша згода') : el.validity.valueMissing ? T('Заповніть це поле') : el.validationMessage;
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
      const res = await fetch('/api/order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...data, lang: LANG }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || T('Помилка сервера'));
      return json;
    } catch (err) {
      errorEl.textContent = T('Не вдалося надіслати замовлення: {e}. Спробуйте ще раз або зателефонуйте нам.', { e: err.message });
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
      for (const key of Object.keys(cart)) {
        const { id, color } = parseKey(key);
        const p = byId[id];
        const colors = p?.colors || [];
        if (!p || !p.available || (color && !colors.some((c) => c.name === color))) { delete cart[key]; continue; }
        // Товар без кольору в кошику (додано до появи кольорів): ставимо основний колір
        if (!color && colors.length) {
          const k2 = cartKey(id, colors[0].name);
          cart[k2] = Math.min(99, (cart[k2] || 0) + cart[key]);
          delete cart[key];
        }
      }
      write(cart);
      const ids = Object.keys(cart);
      root.querySelector('[data-cart-empty]').hidden = ids.length > 0;
      root.querySelector('[data-cart-filled]').hidden = ids.length === 0;
      let total = 0;
      root.querySelector('[data-cart-items]').innerHTML = ids.map((id) => {
        const { id: pid, color } = parseKey(id);
        const p = byId[pid];
        const c = color ? p.colors.find((x) => x.name === color) : null;
        const image = c?.image || p.image;
        const cLabel = c?.label || color;
        const sum = p.price * cart[id];
        total += sum;
        return `<li class="cart-row">
          <a class="cart-thumb" href="${p.url}">${image ? `<img src="${esc(image)}" alt="" width="80" height="80">` : ''}</a>
          <div class="cart-info">
            <a class="cart-name" href="${p.url}">${esc(p.name)}</a>
            ${color ? `<span class="small">${T('Колір')}: ${esc(cLabel)}</span>` : ''}
            <span class="muted small">${fmt(p.price)} ${T('за шт.')}</span>
          </div>
          <div class="stepper">
            <button type="button" data-step="-1" aria-label="${T('Менше')}">−</button>
            <input type="number" inputmode="numeric" min="1" max="99" value="${cart[id]}" data-qty="${esc(id)}" aria-label="${T('Кількість')}: ${esc(p.name)}${color ? ', ' + esc(cLabel) : ''}">
            <button type="button" data-step="1" aria-label="${T('Більше')}">+</button>
          </div>
          <strong class="cart-sum">${fmt(sum)}</strong>
          <button type="button" class="remove" data-remove="${esc(id)}" aria-label="${T('Видалити')} ${esc(p.name)}${color ? ', ' + esc(cLabel) : ''}">×</button>
        </li>`;
      }).join('');
      root.querySelectorAll('[data-cart-total]').forEach((el) => (el.textContent = fmt(total)));
      const free = root.querySelector('[data-free-shipping]');
      if (free && FREE_FROM) {
        const left = FREE_FROM - total;
        free.innerHTML = left > 0
          ? `${T('До безкоштовної доставки залишилось')} <strong>${fmt(left)}</strong><span class="bar"><span style="width:${Math.min(100, (total / FREE_FROM) * 100)}%"></span></span>`
          : `<strong>${T('Доставка безкоштовна')}</strong> 🎉`;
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

    initNovaPoshta(form);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!validate(form)) return;
      const data = Object.fromEntries(new FormData(form));
      data.items = Object.entries(read()).map(([key, qty]) => ({ ...parseKey(key), qty }));
      const json = await submitOrder(form, data);
      if (!json) return;
      localStorage.removeItem(KEY);
      location.href = P + '/thanks/?n=' + encodeURIComponent(json.orderId);
    });
    form.addEventListener('input', (e) => { if (e.target.classList.contains('touched')) validate(form); });

    render();
  }

  // Поле з випадним списком підказок (місто, відділення): ↑ ↓ Enter Esc, мишка або дотик
  let acId = 0;
  function autocomplete(input, { load, render, pick, minLength = 0 }) {
    const list = document.createElement('ul');
    list.className = 'ac-list';
    list.id = `ac-${++acId}`;
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    input.setAttribute('aria-controls', list.id);
    input.after(list);
    let items = [];
    let active = -1;
    let timer;
    let seq = 0;
    const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; };
    const highlight = (i) => {
      active = i;
      [...list.children].forEach((li, k) => li.setAttribute('aria-selected', k === i));
      list.children[i]?.scrollIntoView({ block: 'nearest' });
    };
    const choose = (i) => { if (items[i]) { pick(items[i]); close(); } };
    const show = (html) => { list.innerHTML = html; list.hidden = false; input.setAttribute('aria-expanded', 'true'); };
    async function update() {
      const q = input.value.trim();
      if (q.length < minLength) return close();
      const my = ++seq;
      let res;
      try { res = await load(q); } catch { if (my === seq) show(`<li class="ac-empty">${T('Не вдалося завантажити, введіть вручну')}</li>`); items = []; return; }
      if (my !== seq) return;
      if (res === null) return close();
      items = res;
      if (!items.length) return show(`<li class="ac-empty">${T('Нічого не знайдено')}</li>`);
      show(items.map((it, i) => `<li role="option" id="${list.id}-${i}" aria-selected="false" data-i="${i}">${render(it)}</li>`).join(''));
      active = -1;
    }
    input.addEventListener('input', (e) => { if (!e.isTrusted) return; clearTimeout(timer); timer = setTimeout(update, 250); });
    input.addEventListener('focus', () => { if (input.value.trim().length >= minLength) update(); });
    input.addEventListener('keydown', (e) => {
      if (list.hidden || !items.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); highlight(Math.min(items.length - 1, active + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); highlight(Math.max(0, active - 1)); }
      else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(active); }
      else if (e.key === 'Escape') close();
    });
    list.addEventListener('mousedown', (e) => e.preventDefault()); // не втрачати фокус до кліку
    list.addEventListener('click', (e) => { const li = e.target.closest('[data-i]'); if (li) choose(Number(li.dataset.i)); });
    input.addEventListener('blur', () => setTimeout(close, 150));
    return { close };
  }

  // Нова пошта: місто з довідника НП, далі відділення або поштомат цього міста
  function initNovaPoshta(form) {
    const delivery = form.querySelector('[data-delivery]');
    const city = form.querySelector('[data-np-city]');
    const cityRef = form.querySelector('[name="cityRef"]');
    const addr = form.querySelector('[data-np-warehouse]');
    const label = form.querySelector('[data-address-label]');
    const hint = form.querySelector('[data-address-hint]');
    if (!delivery || !city || !addr) return;
    const api = (qs) => fetch('/api/np?' + qs + (LANG === 'ru' ? '&lang=ru' : '')).then((r) => r.json()).then((j) => { if (!j.ok) throw new Error(j.error); return j.items; });
    const isNP = () => /нова пошта|новая почта/i.test(delivery.value);
    const isBranch = () => isNP() && /відділ|поштомат|отделени|почтомат/i.test(delivery.value);

    autocomplete(city, {
      minLength: 2,
      load: (q) => (isNP() ? api('city=' + encodeURIComponent(q)) : Promise.resolve(null)),
      render: (c) => `<span>${esc(c.name)}</span><small>${esc([c.type, c.area && c.area + ' ' + T('обл.')].filter(Boolean).join(', '))}</small>`,
      pick: (c) => {
        city.value = c.area && !/^ки[їе]в$/i.test(c.name) ? `${c.name} (${c.area} ${T('обл.')})` : c.name;
        cityRef.value = c.ref;
        addr.value = '';
        city.dispatchEvent(new Event('input', { bubbles: true }));
        if (isBranch()) addr.focus();
      },
    });
    // Місто змінили вручну: відділення попереднього міста вже не підходять
    city.addEventListener('input', (e) => { if (e.isTrusted) cityRef.value = ''; });

    const wh = autocomplete(addr, {
      load: (q) => {
        if (!isBranch()) return Promise.resolve(null);
        if (!cityRef.value) return Promise.resolve([]);
        return api(`warehouses=${cityRef.value}&q=${encodeURIComponent(q)}`);
      },
      render: (w) => `<span>${esc(w.name)}${w.kind === 'postomat' ? `<span class="ac-kind">${T('поштомат')}</span>` : ''}</span>`,
      pick: (w) => { addr.value = w.name; addr.dispatchEvent(new Event('input', { bubbles: true })); },
    });

    function syncMode() {
      const branch = isBranch();
      label.textContent = T(branch ? 'Відділення або поштомат*' : /кур'?єр|курьер|адрес/i.test(delivery.value) ? 'Адреса доставки (вулиця, будинок, квартира)*' : 'Відділення*');
      addr.placeholder = branch ? T('Номер відділення або вулиця') : '';
      hint.hidden = !branch;
      addr.setAttribute('role', branch ? 'combobox' : 'textbox');
      city.placeholder = isNP() ? T('Почніть вводити назву') : '';
      wh.close();
    }
    delivery.addEventListener('change', () => { addr.value = ''; syncMode(); });
    syncMode();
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
      const json = await submitOrder(form, { ...Object.fromEntries(new FormData(form)), quick: true, items: [{ id, color: pickedColor(id), qty }] });
      if (json) location.href = P + '/thanks/?n=' + encodeURIComponent(json.orderId);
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
  if (num && n) num.textContent = T('Номер замовлення: {n}', { n });

  updateCount();
})();
