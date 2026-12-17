# CLAUDE.md: контекст для агента

Інтернет-магазин посуду **moReko** (moreko.space). Статичний сайт-самопис:
Google Таблиця як CMS, Node-скрипт генерує HTML, Cloudflare Pages його роздає,
Pages Function приймає замовлення й передає їх у приватну Google Таблицю лідів (Apps Script), яка пересилає їх у Telegram.
Мова сайту й коментарів у коді українська. Спілкуйся з власником українською або англійською, **ніколи російською**.

Інструкція для людини (налаштування таблиці, Cloudflare, Apps Script): `README.md`. Цей файл для агента.

## Архітектура

```
Google Sheets (аркуш Products, CSV через gviz або SHEET_CSV_URL)
   │  npm run build  (src/build.mjs, без npm-залежностей, Node ≥18, на Cloudflare NODE_VERSION=20)
   ▼
dist/  статичний HTML + products.json + feed.xml + sitemap.xml
   │  Cloudflare Pages (build: npm run build, output: dist)
   ▼
moreko.space ── POST /api/order ──► functions/api/order.js ──► Apps Script doPost (apps-script/leads.gs)
                                              │                      ├─► аркуш «Ліди» (окрема приватна таблиця)
                                              │                      └─► Telegram Bot API
                                              └─ якщо таблиця не відповіла / telegram:false ──► Telegram напряму
```

Перезбірка запускається через Deploy Hook Cloudflare: меню «Сайт → Опублікувати зміни» у таблиці (`apps-script/publish.gs`) і, за бажанням, щоночний тригер.

## Карта файлів

| Файл | Що робить |
|---|---|
| `src/build.mjs` | Точка входу. Читає `content/site.json`, тягне товари, копіює `static/`, скачує фото, пише всі сторінки, `products.json`, `sitemap.xml`, `robots.txt`, `feed.xml`. Виводить попередження (TODO в реквізитах, товари без ціни чи фото). `STRICT=1` робить попередження помилкою. |
| `src/products.mjs` | Завантаження CSV (`SHEET_ID`+`SHEET_NAME` → gviz URL, або `SHEET_CSV_URL`, або `--sample` → `data/sample-products.csv`). Аліаси колонок (укр/англ), парсинг ціни ("1 299,50"), `slugify` з транслітерацією, нормалізація посилань Google Drive. Сортування: спершу товари в наявності, потім за `sort`. |
| `src/csv.mjs` | Власний RFC 4180 парсер (лапки, переноси в полях). |
| `src/images.mjs` | Скачує фото в `dist/img/p/<id>-<n>.<ext>`, кеш у `.cache/img` (sha1 від URL). Якщо скачати не вдалось, лишає зовнішній URL і додає попередження. Локальні шляхи `/…` не чіпає. |
| `src/templates.mjs` | Уся розмітка: `layout` (head, шапка, підвал), `homePage`, `categoryPage`, `productPage`, `productCard`, `cartPage`, `thankYouPage`, `notFoundPage`, JSON-LD (`productJsonLd`, `breadcrumbJsonLd`, `organizationJsonLd`). Хелпери `esc`, `formatPrice`, `categoryUrl`, `descriptionToHtml`. |
| `src/serve.mjs` | Локальний статичний сервер для `dist/` на :8788 (без `/api/order`). |
| `content/site.json` | Бренд, тексти головної (`home`), реквізити продавця (`seller`), доставка, оплата, повернення, меню. Поля з `TODO` ще не заповнені власником. |
| `content/pages/*.html` | Інфо-сторінки: about, contacts, delivery-payment, returns, offer, privacy. Перші рядки `<!-- title: … -->` і `<!-- description: … -->`. Змінні `{{seller.phone}}`, `{{list:delivery.methods}}`, а також спеціальні `{{baseUrl}}`, `{{phoneHref}}`, `{{offerDate}}`, `{{freeDeliveryText}}`, `{{socialLinks}}`. Кожен новий `.html` автоматично стає сторінкою `/<ім'я>/`. |
| `static/styles.css` | Увесь CSS. Тема в `:root` на початку файлу. В кінці блок «UX-доповнення». |
| `static/app.js` | Клієнтський JS без бібліотек: кошик у `localStorage` (`cart.v1` = `{id: qty}`), повідомлення «додано в кошик», кнопки −/+, валідація з помилками під полями, відправка замовлення, «Покупка в один клік», закріплена мобільна панель «Купити», мобільне меню, галерея. |
| `static/_headers` | Заголовки безпеки й кешу для Cloudflare Pages. |
| `static/img/` | `favicon.svg`, `visa.svg`, `mastercard.svg` (спрощені, треба замінити на офіційні від еквайра). |
| `functions/api/order.js` | `POST /api/order`. Пастка для ботів (поле `website`), перевірка полів і телефону, згода з офертою. **Ціни перераховуються з `/products.json` через `env.ASSETS`**, браузеру не довіряємо. Режим `quick: true` вимагає лише ім'я й телефон. Збирає об'єкт `lead` `{orderId, type, name, phone, email, city, delivery, address, payment, items[{id,name,qty,price,sum}], total, comment}` і шле `{secret, lead}` на `LEADS_WEBHOOK_URL`. Якщо вебхук недоступний або відповів `telegram:false`, надсилає напряму в Telegram (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`) з приміткою. Якщо не вдалося нічого, повертає 502. |
| `apps-script/leads.gs` | Скрипт **окремої приватної** таблиці лідів. `doPost` (перевіряє `LEADS_SECRET`, `appendRow`, одразу шле в Telegram, ставить статус ✅/⚠️ у колонці «Telegram»). `handleEdit`: **встановлюваний** onEdit для ручних рядків (надсилає, коли є ім'я й телефон, а статус порожній). `sendPending`: раз на 10 хв повторює ⚠️. Меню «Ліди»: майстер `setup()` (токен через діалог → `getMe` → chat id з `getUpdates` → тригери → тест), тестовий лід, показ секрету. Токен, chat id і секрет зберігаються в Script Properties. |
| `apps-script/publish.gs` | Меню в таблиці **товарів**, яке викликає Deploy Hook (`DEPLOY_HOOK_URL` у властивостях скрипту). Окремий проєкт, не плутати з `leads.gs`. |
| `data/` | Тестові товари й SVG-заглушки, використовуються тільки з `--sample` (у прод не копіюються). |

## Колонки таблиці (аліаси в `ALIASES`, `src/products.mjs`)

`name|назва`* · `price|ціна`* · `description|опис` · `image|фото` (кілька через перенос рядка, кому, `;` або `|`) ·
`id|артикул|slug|sku` · `old_price|стара ціна` · `available|наявність` (порожньо = так) ·
`category|категорія` · `badge|мітка` (ХІТ) · `sort|порядок` · `hidden|приховати`.
Рядок без ціни пропускається з попередженням. Дублікати `id` отримують суфікс `-2`, `-3`.

## Згенеровані маршрути

`/` · `/product/<id>/` · `/category/<slugify(назва)>/` · `/about/` `/contacts/` `/delivery-payment/` `/returns/` `/offer/` `/privacy/` ·
`/cart/` `/thanks/` (noindex) · `/404.html` · `/products.json` · `/feed.xml` (Google Merchant, RSS з `g:`) · `/sitemap.xml` · `/robots.txt`.

## Правила та домовленості

- **Без npm-залежностей.** Збірка повинна працювати на чистому Node. Не додавай фреймворки й бандлери без прохання власника.
- **Товари не беремо з moreko.space.** Їх завантажить власник у таблицю. Звідти взяті лише стиль і тексти (банер, переваги, слоган, назви категорій).
- **Вимоги мерчанта (LiqPay, WayForPay, Mono тощо) не ламати:** на кожній сторінці підвал з реквізитами ФОП, телефоном, email, посиланнями на оферту, політику, доставку й повернення, логотипами Visa/MC. Чекбокс згоди з офертою в обох формах замовлення. Ціни в грн.
- Увесь вивід з таблиці проходить через `esc()`. JSON-LD екранується `<` → `<`.
- Нові тексти для власника пиши в `content/site.json` або `content/pages/`, а не хардкодом у шаблонах (виняток: службові підписи UI).
- Дизайн: шрифт Mulish, логотип Cormorant Garamond (`brand.logoParts`: «mo» #1f0f1d, «R» #f2a1a1, «eko» #0f4f48), бежевий банер з великим радіусом, цифри переваг у темних колах, картки товару по центру з міткою «ХІТ» і знижкою −N%.
- UX-стандарти, яких дотримуємось: зони натискання ≥44px, `:focus-visible`, посилання «Перейти до вмісту», підписи для всіх полів, жодного горизонтального скролу на 390px, перше зображення без `loading="lazy"` (`fetchpriority="high"`), решта lazy.
- Блок «Хіти» показується лише коли товарів >8 (інакше дублює каталог). Банер без `home.image` стає однією колонкою.
- Коміти без ідентифікаторів моделі. Гілка розробки досі `ccr-ba6156f3-9p7xi5`. `main` у репозиторії порожній: злиття в `main` вирішує власник.

## Як перевіряти зміни

```bash
npm run build:sample                 # збірка на data/sample-products.csv
node src/serve.mjs &                 # http://localhost:8788
SHEET_ID=<id> npm run build          # з реальною таблицею (потрібен доступ до docs.google.com)
STRICT=1 npm run build               # упасти, якщо лишилися TODO чи інші попередження
npx wrangler pages dev dist          # разом з /api/order; у .dev.vars TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
```

Чек-лист після змін верстки (Playwright доступний через `require('playwright')`):
1. На 390px і 1280px немає горизонтального скролу (`document.documentElement.scrollWidth <= innerWidth`) на `/`, `/product/<id>/`, `/cart/` (з товаром у `localStorage['cart.v1']`), `/category/<slug>/`, `/offer/`.
2. Немає `pageerror` у консолі.
3. Сценарій: «У кошик» на головній (з'являється повідомлення, лічильник у шапці) → товар → кнопки −/+ → кошик → порожня форма (помилки під полями, фокус на першому полі) → неправильний телефон (підказка формату).
4. `/api/order` можна протестувати без мережі, імпортувавши `onRequestPost` і підставивши `env.ASSETS.fetch`, що віддає `dist/products.json`, а також заглушку `globalThis.fetch` для Telegram.

## Підводні камені

- **Ліди та onEdit.** onEdit (простий і встановлюваний) спрацьовує лише на правки людини в UI, а не на `appendRow` зі скрипту чи API. Тому лід із сайту надсилається в Telegram у `doPost`, а `handleEdit` обробляє лише ручні рядки. Не називай функцію `onEdit`: простий тригер не має доступу до `UrlFetchApp` і запустився б паралельно, дублюючи відправку.
- **Ліди тримай в окремій приватній таблиці.** Таблиця товарів публічна (gviz читає будь-який аркуш), тож аркуш «Ліди» в ній розкрив би телефони клієнтів.
- **Секрети ніколи не комітимо.** Токен бота живе тільки в Script Properties і Cloudflare Secrets.
- Вебзастосунок Apps Script відповідає 302-редиректом на googleusercontent.com, `fetch` з `redirect: 'follow'` це обробляє. Після правок `leads.gs` потрібна **нова версія розгортання**, інакше `/exec` працює зі старим кодом.
- `leads.gs` можна протестувати в Node через `vm` з моками `SpreadsheetApp`, `UrlFetchApp`, `PropertiesService`, `LockService`, `ScriptApp`, `ContentService`, `Utilities`, `Session`.

- `gviz/tq?tqx=out:csv` працює, лише якщо таблиця відкрита «усім, хто має посилання». Інакше Google віддає HTML, і збірка падає з помилкою про закриту таблицю.
- Google Drive: посилання `file/d/<ID>/view` перетворюється на `uc?export=download&id=<ID>`. Дуже великі файли Drive віддає сторінкою підтвердження. Якщо фото не скачалось, дивись попередження збірки.
- Cloudflare Pages Functions підхоплюються з `functions/` у корені репозиторію (не з `dist/`).
- `/products.json` кешується 60 с (`_headers`). Після публікації ціни в перевірці замовлення оновлюються майже одразу.
- Версія CSS/JS у посиланнях: `?v=<buildId>`, тому кеш `immutable` безпечний.
- У хмарних сесіях Claude Code мережа може блокувати moreko.space і docs.google.com. Тоді збирай з `--sample`.

## Стан і що ще не зроблено

Готово: ліди в Google Таблицю й Telegram (з резервним каналом і onEdit для ручних лідів), генератор, усі сторінки для мерчанта, кошик і оформлення, «Покупка в один клік», Telegram, фід Merchant, sitemap, JSON-LD (Product, BreadcrumbList, OnlineStore), UX-аудит (мобільний кошик, доступність, повідомлення, кнопки −/+, знижка, економія, закріплена панель «Купити», схожі товари, прогрес безкоштовної доставки).

Чекає на власника:
- заповнити `TODO` у `content/site.json` (ФОП, РНОКПП, адреси, IBAN, банк, телефон, email, Instagram); телефон `+380 00 555 12 34` демонстраційний;
- фото банера: `static/img/hero.jpg` + `"home.image": "/img/hero.jpg"`;
- офіційні логотипи Visa/Mastercard;
- Cloudflare Pages: змінні `SHEET_ID`, `LEADS_WEBHOOK_URL`, `LEADS_SECRET`, `TELEGRAM_*`, домен, Deploy Hook; Apps Script `publish.gs` у таблиці товарів;
- таблиця лідів: створити, вставити `leads.gs`, пройти «Ліди → 1. Налаштувати Telegram», розгорнути вебзастосунок (README, розділ 5).

Можливі наступні кроки (лише на прохання власника): онлайн-оплата через API еквайра в `functions/api/order.js` (створити рахунок і переадресувати), пошук і фільтри (коли товарів >30–40), відгуки, аналітика (GA4 / Meta Pixel з подіями `AddToCart`, `Purchase`), багатомовність (на moreko.space були Укр/Рус).
