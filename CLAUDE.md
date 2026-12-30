# CLAUDE.md: контекст для агента

Інтернет-магазин посуду **moReko** (moreko.space). Статичний сайт-самопис:
Google Таблиця як CMS, Node-скрипт генерує HTML, Cloudflare Pages його роздає,
Pages Function приймає замовлення й передає їх у приватну Google Таблицю лідів (Apps Script), яка пересилає їх у Telegram.
Мова сайту й коментарів у коді українська. Спілкуйся з власником українською або англійською, **ніколи російською**.

Інструкція для людини (налаштування таблиці, Cloudflare, Apps Script): `README.md`. Цей файл для агента.

## Архітектура

```
Google Sheets (аркуш Products, CSV через gviz або SHEET_CSV_URL)
   │  npm run build  (src/build.mjs, Node ≥18, на Cloudflare NODE_VERSION=20; єдина залежність sharp)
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
| `src/images.mjs` | Скачує фото (кеш оригіналів у `.cache/img`, sha1 від URL) і через `sharp` стискає паралельно в AVIF і WebP шириною 200/400/700/1040 + JPEG 1040 (для og:image, фіду, «відкрити повністю»). Файли `dist/img/p/<id>-<n>-<hash8>-<w>.<ext>`, готові варіанти кешуються в `.cache/img/v`. `p.images` після цього містить URL JPEG; варіанти дає `imageVariants(url)`. Без `sharp` копіює оригінал з попередженням. Якщо скачати не вдалось, лишає зовнішній URL. Власні оригінали (`https://moreko-space.pages.dev/img/src/…`, `moreko.space/img/src/…` або `/img/src/…`) читає з `static/img/src/` без мережі; інші локальні шляхи `/…` і `--sample` не чіпає. |
| `src/i18n.mjs` | Мови: `LANGS = ['uk','ru']`, українська в корені, російська під `/ru/`. `setLocale()`, `L('укр. рядок', {vars})` (переклад з `content/i18n/<мова>.json → ui`, ключ = український рядок; відсутні збірка виводить у попередженнях), `u(path[, lang])` додає мовний префікс до внутрішніх посилань (не чіпає `/img`, `/styles.css`, `/app.js`, `/api`). |
| `src/templates.mjs` | Уся розмітка: `layout` (head, шапка, підвал), `homePage`, `categoryPage`, `productPage`, `productCard`, `cartPage`, `thankYouPage`, `notFoundPage`, JSON-LD (`productJsonLd`, `breadcrumbJsonLd`, `organizationJsonLd`). Усі видимі рядки через `L()`, усі внутрішні `href` через `u()`; шаблони отримують шляхи **без** префікса (`path`, `c.url`, `productUrl(p)`). `layout` виводить `hreflang` (uk, ru, x-default) і перемикач мови `langSwitch`. Хелпери `esc`, `formatPrice`, `categoryUrl`, `descriptionToHtml`, `picture()` (`<picture>` з AVIF/WebP `srcset` і `sizes`; усі фото товарів виводь тільки через нього), `thumbUrl()` (WebP 200 для кошика). |
| `src/serve.mjs` | Локальний статичний сервер для `dist/` на :8788 (без `/api/order`). |
| `content/i18n/ru.json` | Російська версія: `site` (глибоке злиття поверх `site.json`; масиви замінюються цілком), `values` (назви категорій, кольорів, міток з таблиці: укр → рос), `ui` (рядки шаблонів). |
| `content/pages/ru/*.html` | Переклади інфо-сторінок (ті самі змінні). Внутрішні `href="/…"` у тексті збірка сама переписує на `/ru/…`. Немає файлу → українська сторінка з попередженням. |
| `content/site.json` | Бренд, тексти головної (`home`), реквізити продавця (`seller`), доставка, оплата, повернення, меню. Поля з `TODO` ще не заповнені власником. |
| `content/pages/*.html` | Інфо-сторінки: about, contacts, delivery-payment, returns, offer, privacy. Перші рядки `<!-- title: … -->` і `<!-- description: … -->`. Змінні `{{seller.phone}}`, `{{list:delivery.methods}}`, умовний блок `{{#if seller.legalAddress}}…{{/if}}` (виводиться, лише коли поле заповнене), а також спеціальні `{{baseUrl}}`, `{{phoneHref}}`, `{{offerDate}}`, `{{freeDeliveryText}}`, `{{socialLinks}}`. Кожен новий `.html` автоматично стає сторінкою `/<ім'я>/`. |
| `static/styles.css` | Увесь CSS. Тема в `:root` на початку файлу. Липка шапка на десктопі ≈140 px, тому липкі блоки (`.gallery`, `.cart-summary`) мають `top: 160px`; при зміні висоти шапки поправ і їх. |
| `static/app.js` | Клієнтський JS без бібліотек: кошик у `localStorage` (`cart.v1` = `{"id" або "id|Колір": qty}`), вибір кольору (перемикає фото галереї, мініатюра кольору перемикає колір), повідомлення «додано в кошик», кнопки −/+, валідація з помилками під полями, відправка замовлення, «Покупка в один клік», закріплена мобільна панель «Купити», мобільне меню, галерея. |
| `static/_headers` | Заголовки безпеки й кешу для Cloudflare Pages. |
| `static/img/` | `favicon.svg`, `visa.svg`, `mastercard.svg` (спрощені, треба замінити на офіційні від еквайра). |
| `functions/api/order.js` | `POST /api/order`. Пастка для ботів (поле `website`), перевірка полів і телефону, згода з офертою. **Ціни перераховуються з `/products.json` через `env.ASSETS`**, браузеру не довіряємо. Режим `quick: true` вимагає лише ім'я й телефон. Колір (`it.color`) перевіряється за `p.colors` і дописується до назви товару в ліді. Збирає об'єкт `lead` `{orderId, type, name, phone, email, city, delivery, address, payment, items[{id,name,color,qty,price,sum}], total, comment}` і шле `{secret, lead}` на `LEADS_WEBHOOK_URL`. Якщо вебхук недоступний або відповів `telegram:false`, надсилає напряму в Telegram (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`) з приміткою. Якщо не вдалося нічого, повертає 502. |
| `functions/api/np.js` | `GET /api/np?city=…` (міста, спершу точний збіг і міста) і `GET /api/np?warehouses=<CityRef>&q=…` (відділення й поштомати; запит до НП за найдовшим словом, решта слів і «поштомат/відділення» фільтруються тут, число збігається як окреме число, точний номер першим). Проксі до API Нової пошти, працює без ключа; необов'язковий Secret `NOVA_POSHTA_API_KEY`. Кеш на краю Cloudflare (міста доба, відділення година), версія в ключі кешу `v=2`. У кошику `initNovaPoshta()` в `static/app.js`: автодоповнення міста (зберігає `cityRef`) і відділення для способу «Нова пошта — до відділення або поштомату»; для кур'єра й Укрпошти поле адреси звичайне. |
| `apps-script/leads.gs` | Скрипт **окремої приватної** таблиці лідів. `doPost` (перевіряє `LEADS_SECRET`, `appendRow`, одразу шле в Telegram, ставить статус ✅/⚠️ у колонці «Telegram»). `handleEdit`: **встановлюваний** onEdit для ручних рядків (надсилає, коли є ім'я й телефон, а статус порожній). `sendPending`: раз на 10 хв повторює ⚠️. Меню «Ліди»: майстер `setup()` (токен через діалог → `getMe` → `pickChat_`: **лише групи/супергрупи** з `getUpdates`, особисті чати ігноруються; одна група береться одразу, кілька — запит номера (з редактора — найсвіжіша + список у журнал); враховує `migrate_to_chat_id` і видалення бота з групи; `TELEGRAM_CHAT_ID_INIT` задає id вручну → тригери → тест), тестовий лід, показ секрету. Без вікон: `setupFromEditor()` бере токен з `TELEGRAM_BOT_TOKEN_INIT`. Працює і як окремий проєкт (`SPREADSHEET_ID` → `openById`). Створити проєкт Apps Script через коннектори Google Drive/Sheets не можна (Drive відмовляє в імпорті `application/vnd.google-apps.script+json`), тому скрипт вставляє людина. Токен, chat id і секрет зберігаються в Script Properties. |
| `apps-script/publish.gs` | Меню «Сайт» у таблиці **товарів**, яке викликає Deploy Hook (`DEPLOY_HOOK_URL` у коді або властивостях скрипту). Окремий проєкт, не плутати з `leads.gs`. |
| `data/` | Тестові товари й SVG-заглушки, використовуються тільки з `--sample` (у прод не копіюються). |

## Колонки таблиці (аліаси в `ALIASES`, `src/products.mjs`)

`name|назва`* · `price|ціна`* · `description|опис` · `image|фото` (кілька через перенос рядка, кому, `;` або `|`) ·
`id|артикул|slug|sku` · `old_price|стара ціна` · `available|наявність` (порожньо = так) ·
`category|категорія` · `badge|мітка` (ХІТ) · `sort|порядок` · `hidden|приховати` · `name_ru|назва ru` · `description_ru|опис ru` (російська версія; порожньо = український текст + попередження).
`colors|кольори`: по рядку на колір, `Назва [#hex]: фото1, фото2`. Фото кольорів додаються в `p.images`, `p.colors = [{name, hex, images: [індекси в p.images]}]`; перший колір основний (`mainImage()` у картці, og:image, `products.json`). Колір кружечка за назвою (`COLOR_HEX` у `src/products.mjs`). У кошику ключ `id|Колір`, у замовленні `items[].color`, `order.js` перевіряє колір за `products.json`.
`articles|артикули` через кому; якщо колонки немає, беруться з рядка «Артикули: …» у колонці `джерело`. У товару з кольорами порядок артикулів = порядок кольорів (`c.article`, сторінка показує артикул вибраного кольору), у набору показуються всі. Немає артикула → «Код товару» з `id` + попередження. `sku` у JSON-LD лишається `id`. У фідах кожен колір є окремою позицією: перший має `g:id` = `id`, решта `id-<slug кольору>`, спільний `g:item_group_id`, посилання `?color=<укр. назва>` вибирає колір на сторінці.
Рядок без ціни пропускається з попередженням. Дублікати `id` отримують суфікс `-2`, `-3`.

## Згенеровані маршрути

`/` · `/catalog/` · `/product/<id>/` · `/category/<slugify(назва)>/` · `/about/` `/contacts/` `/delivery-payment/` `/returns/` `/offer/` `/privacy/` ·
`/cart/` `/thanks/` (noindex) · `/404.html` · `/products.json` · `/feed.xml` (Google Merchant, RSS з `g:`) · `/sitemap.xml` · `/robots.txt`.
Усе, крім `sitemap.xml` і `robots.txt`, повторюється російською під `/ru/` (`/ru/product/<id>/`, `/ru/feed.xml`, `/ru/products.json`, `/ru/404.html`). Адреса категорії однакова в обох мовах (slug з української назви). Ключі товару (`id`, українські назви кольорів `c.name`) спільні, тому кошик `cart.v1` один на обидві версії, а `order.js` перевіряє замовлення за українським `/products.json`. Підпис кольору мовою сторінки: `c.label` (у `products.json` поле `label`, у радіокнопці `data-label`). `app.js` бере мову з `<html lang>`, свої рядки перекладає словником `RU` усередині файлу, шле `lang` у `/api/order`; `order.js` дописує « (RU)» до `lead.type`, у Telegram «· RU». `/api/np?…&lang=ru` повертає назви НП російською.

## Правила та домовленості

- **Мінімум npm-залежностей.** Єдиний виняток: `sharp` для стискання фото (власник попросив максимальну оптимізацію). Не додавай фреймворки й бандлери без прохання власника.
- **Товари не беремо з moreko.space** (там Horoshop за JS-перевіркою). Товари в таблиці взяті з посадкових сторінок moreko.shop (див. «Стан»), з moreko.space лише стиль і тексти.
- **Вимоги мерчанта (LiqPay, WayForPay, Mono тощо) не ламати:** на кожній сторінці підвал з реквізитами ФОП, телефоном, email, посиланнями на оферту, політику, доставку й повернення, логотипами Visa/MC. Чекбокс згоди з офертою в обох формах замовлення. Ціни в грн.
- Увесь вивід з таблиці проходить через `esc()`. JSON-LD екранується `<` → `<`.
- Нові тексти для власника пиши в `content/site.json` або `content/pages/`, а не хардкодом у шаблонах (виняток: службові підписи UI, але й вони через `L()` з перекладом у `content/i18n/ru.json → ui`). **Кожну нову фразу дублюй російською**: збірка перелічує неперекладені рядки, товари й сторінки в попередженнях.
- Дизайн (з 2026-12-10): структура за мотивами великих посудних магазинів, але **без згадок чужих брендів**. Темна верхня смуга, шапка з пошуком (підказки з `products.json`), телефоном і кошиком, смуга навігації `--primary-soft` з кнопкою «Каталог» (випадне меню категорій) і плашкою безкоштовної доставки; на мобільному бургер-меню збоку. Головна: банер + 2 промо-плитки категорій (`home.promos`), панель переваг з іконками (`home.benefits`), картки категорій, стрічки товарів зі стрілками («Найкращі пропозиції» по черзі з категорій + стрічка на кожну категорію), блок «Про нас» (`home.about`), темний CTA з телефоном. Картки з рамкою, мітки −N% і ХІТ, «Економія», кнопка-кошик. `/catalog/` з чипами категорій, сортуванням і пошуком `?q=`. Кольори moReko: `--primary` #0f4f48, `--pink` #f2a1a1, `--text` #1f0f1d, `--beige` #f6f2ec; шрифт Mulish, логотип Cormorant Garamond (`brand.logoParts`). Фото сайту (банер, «Про нас», категорії) у `static/img/src/site/` (взяті з moreko.space), задаються в `content/site.json` (`home.image`, `home.about.image`, `categories.<назва>.image`) і стискаються тим самим конвеєром.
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
1. На 390px і 1280px (обидві мови: без префікса і з `/ru`) немає горизонтального скролу (`document.documentElement.scrollWidth <= innerWidth`) на `/`, `/product/<id>/`, `/cart/` (з товаром у `localStorage['cart.v1']`), `/category/<slug>/`, `/offer/`.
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
- Версія CSS/JS у посиланнях: `?v=<buildId>`, тому кеш `immutable` безпечний. Фото в `/img/p/` мають хеш вмісту в назві й теж `immutable` (у `_headers` `! Cache-Control` скидає загальне правило `/img/*`).
- Холодна збірка з фото ~20–60 с (кодування AVIF). Ширини/якість у константах `WIDTHS`, `AVIF`, `WEBP` в `src/images.mjs`.
- У хмарних сесіях Claude Code мережа може блокувати moreko.space і docs.google.com. Тоді збирай з `--sample`.

## Стан і що ще не зроблено

Готово: ліди в Google Таблицю й Telegram (з резервним каналом і onEdit для ручних лідів), генератор, усі сторінки для мерчанта, кошик і оформлення, «Покупка в один клік», Telegram, фід Merchant, sitemap, JSON-LD (Product, BreadcrumbList, OnlineStore), UX-аудит (мобільний кошик, доступність, повідомлення, кнопки −/+, знижка, економія, закріплена панель «Купити», схожі товари, прогрес безкоштовної доставки).

Розгорнуто (2026-12-10): Cloudflare Pages, проєкт `moreko-space` (https://moreko-space.pages.dev), підключений до GitHub, production-гілка `ccr-ba6156f3-9p7xi5`, змінні `SHEET_ID`, `SHEET_NAME`, `NODE_VERSION` задані. Таблиця «moreko.space — товари (CMS)» відкрита за посиланням на читання. Deploy Hook «google-sheet» створено; його URL не комітити.

Фото товарів зберігаються в репозиторії, у таблиці на них посилання `https://moreko-space.pages.dev/img/src/…`. Чисті фото за артикулом постачальника: `static/img/src/26-203-NNN-<n>.webp` (WebP q90, до 1600 px; з креативів власника, папка `крео/` у корені, в git не входить), спільні фото кольорів `lunchbox-720-trio-*`, `lunchbox-1000-trio-*`. Банери наборів `static/img/src/<id>-1.webp` (з moreko.shop, який знесено) мають вшиті старі ціни, тому для одиночних товарів їх замінено чистими фото. Артикули кожного товару записані в колонці «джерело» таблиці CMS. Нове фото: покласти файл туди, задеплоїти, вписати посилання в таблицю (або дати посилання Google Drive).

Джерело товарів: сторінки `https://www.moreko.shop/?page_id=NNN`, на які ведуть групи оголошень `page_id=NNN` у Meta-акаунті Moreko (класи Elementor `kraft-title`, `kraft-desc`, `kraft-price-sale`, `kraft-price-old`, `kraft-hero-img`, `kraft-kit-list`).

Чекає на власника:
- реквізити ФОП, телефон і email заповнені (2026-12-15); бракує юридичної адреси й адреси для повернень (`seller.legalAddress`, `seller.actualAddress` порожні, на сайті рядки приховані). Заглушок `TODO` на сайті не лишати. Еквайра немає: оплата лише при отриманні або на IBAN, онлайн-оплату карткою з текстів прибрано;
- фото банера: `static/img/hero.jpg` + `"home.image": "/img/hero.jpg"`;
- офіційні логотипи Visa/Mastercard;
- Cloudflare Pages: секрети `LEADS_WEBHOOK_URL`, `LEADS_SECRET`, `TELEGRAM_*` (резерв), домен; Apps Script у таблиці товарів (вставити `apps-script/publish.gs` з URL Deploy Hook);
- таблиця лідів: створити окрему приватну таблицю, вставити `leads.gs`, пройти «Ліди → 1. Налаштувати Telegram», розгорнути вебзастосунок (README, розділ 5).

Можливі наступні кроки (лише на прохання власника): онлайн-оплата через API еквайра в `functions/api/order.js` (створити рахунок і переадресувати), пошук і фільтри (коли товарів >30–40), відгуки, аналітика (GA4 / Meta Pixel з подіями `AddToCart`, `Purchase`).
