import { readFile } from 'node:fs/promises';
import { csvToObjects } from './csv.mjs';

// Назви колонок у таблиці: можна писати англійською або українською.
const ALIASES = {
  id: ['id', 'slug', 'код', 'артикул', 'sku'],
  name: ['name', 'title', 'назва'],
  price: ['price', 'ціна'],
  oldPrice: ['old_price', 'oldprice', 'стара ціна', 'стара_ціна'],
  description: ['description', 'опис'],
  images: ['image', 'images', 'photo', 'фото', 'зображення'],
  available: ['available', 'in_stock', 'наявність', 'в наявності'],
  category: ['category', 'категорія'],
  sort: ['sort', 'order', 'порядок'],
  hidden: ['hidden', 'приховати'],
  badge: ['badge', 'label', 'мітка', 'стікер'],
  colors: ['colors', 'color', 'кольори', 'колір'],
  // Артикули постачальника: окрема колонка «артикули» або рядок «Артикули: …» у колонці «джерело»
  articles: ['articles', 'артикули'],
  source: ['source', 'джерело'],
  // Російська версія сайту (/ru/): якщо порожньо, береться український текст
  nameRu: ['name_ru', 'name ru', 'назва ru', 'назва_ru', 'назва (ru)'],
  descriptionRu: ['description_ru', 'description ru', 'опис ru', 'опис_ru', 'опис (ru)'],
};

// Колір кружечка за назвою кольору («Чорний мармур» → чорний). Можна задати й явно: «Бежевий #e6d6bd: фото».
const COLOR_HEX = [
  [/біл|white|молоч/i, '#ffffff'],
  [/чорн|black|графіт/i, '#1f1f1f'],
  [/сір|grey|gray|срібл/i, '#9a9a9a'],
  [/червон|red|бордо/i, '#b8312f'],
  [/блакит|голуб/i, '#8cc2ea'],
  [/синій|синя|blue|navy/i, '#2a4f9a'],
  [/зелен|green|м'ят|мʼят|олив/i, '#5d8a5a'],
  [/рожев|pink|пудр/i, '#f2a1a1'],
  [/жовт|yellow|гірчич/i, '#f0c94a'],
  [/бежев|beige|крем|пісоч/i, '#e6d6bd'],
  [/коричн|brown|шоколад|дерев/i, '#7a5230'],
  [/помаранч|orange/i, '#ee8a3c'],
  [/фіолет|бузк|лаванд|purple/i, '#8e6cc0'],
];
const colorHex = (name) => (COLOR_HEX.find(([re]) => re.test(name)) || [])[1] || null;

function pick(row, field) {
  for (const key of ALIASES[field]) if (row[key] !== undefined && row[key] !== '') return row[key];
  return '';
}

const TRANSLIT = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i',
  й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh',
  ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ы: 'y', э: 'e', ъ: '', ё: 'io', "'": '', '’': '',
};

export function slugify(s) {
  return s
    .toLowerCase()
    .split('')
    .map((c) => (c in TRANSLIT ? TRANSLIT[c] : c))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function parsePrice(v) {
  if (!v) return null;
  const n = Number(String(v).replace(/\s/g, '').replace(',', '.').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Артикули через кому. У товару з кольорами їх порядок відповідає порядку кольорів.
function parseArticles(row) {
  const raw = pick(row, 'articles') || (pick(row, 'source').match(/артикул[аи]?\s*:\s*(.+)/i) || [])[1] || '';
  return [...new Set(raw.split(/[\n,;|]+/).map((s) => s.trim()).filter(Boolean))];
}

function isNo(v) {
  return /^(0|ні|нi|no|false|немає|нема|-)$/i.test(String(v).trim());
}
function isYes(v) {
  return /^(1|так|yes|true|\+|x)$/i.test(String(v).trim());
}

// Посилання з Google Drive перетворюємо на пряме посилання для скачування.
export function normalizeImageUrl(url) {
  url = url.trim();
  const m = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{10,})/);
  if (m) return `https://drive.google.com/uc?export=download&id=${m[1]}`;
  return url;
}

export function sheetCsvUrl() {
  if (process.env.SHEET_CSV_URL) return process.env.SHEET_CSV_URL;
  if (process.env.SHEET_ID) {
    const sheet = encodeURIComponent(process.env.SHEET_NAME || 'Products');
    return `https://docs.google.com/spreadsheets/d/${process.env.SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${sheet}`;
  }
  return null;
}

export async function loadProducts({ sample, root }) {
  let csv;
  if (sample) {
    csv = await readFile(new URL('data/sample-products.csv', root), 'utf8');
  } else {
    const url = sheetCsvUrl();
    if (!url) throw new Error('Не задано SHEET_ID (або SHEET_CSV_URL). Для локальної перевірки: npm run build:sample');
    const res = await fetch(url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`Не вдалося завантажити таблицю: HTTP ${res.status}. Перевірте, що доступ відкрито "усім, хто має посилання".`);
    csv = await res.text();
    if (/^\s*<!DOCTYPE html/i.test(csv)) throw new Error('Google повернув HTML замість CSV: таблиця, найімовірніше, закрита.');
  }

  const rows = csvToObjects(csv);
  const products = [];
  const seen = new Set();
  const warnings = [];

  rows.forEach((row, i) => {
    const line = i + 2;
    const name = pick(row, 'name');
    if (!name) return;
    if (isYes(pick(row, 'hidden'))) return;

    const price = parsePrice(pick(row, 'price'));
    if (price === null) { warnings.push(`Рядок ${line} «${name}»: немає ціни, товар пропущено`); return; }

    let id = slugify(pick(row, 'id') || name);
    if (!id) id = `product-${line}`;
    if (seen.has(id)) { let n = 2; while (seen.has(`${id}-${n}`)) n++; id = `${id}-${n}`; }
    seen.add(id);

    const images = pick(row, 'images').split(/[\n,;|]+/).map((s) => s.trim()).filter(Boolean).map(normalizeImageUrl);
    if (!images.length) warnings.push(`Рядок ${line} «${name}»: немає фото`);

    // Кольори: по одному в рядку, «Назва: фото1, фото2» або просто «Назва».
    // Фото кольору додаються в галерею (якщо їх там ще немає), колір зберігає їхні номери в p.images.
    const colors = [];
    for (const lineRaw of pick(row, 'colors').split(/\n+/)) {
      const m = lineRaw.trim().match(/^([^:]+?)\s*(#[0-9a-f]{3,6})?\s*(?::\s*(.*))?$/i);
      if (!m || !m[1].trim()) continue;
      const cname = m[1].trim().slice(0, 40);
      if (colors.some((c) => c.name.toLowerCase() === cname.toLowerCase())) continue;
      const hex = m[2] || colorHex(cname);
      if (!hex) warnings.push(`Рядок ${line} «${name}»: невідомий колір «${cname}», вкажіть код, наприклад «${cname} #aa8866»`);
      const imgs = (m[3] || '').split(/[\s,;|]+/).filter((u) => /^(https?:)?\/\//.test(u) || u.startsWith('/')).map(normalizeImageUrl).map((u) => {
        let k = images.indexOf(u);
        if (k < 0) { images.push(u); k = images.length - 1; }
        return k;
      });
      colors.push({ name: cname, hex: hex || '#cccccc', images: imgs });
    }

    const articles = parseArticles(row);
    if (!articles.length) warnings.push(`Рядок ${line} «${name}»: немає артикула`);
    else if (colors.length) {
      if (articles.length === colors.length) colors.forEach((c, k) => { c.article = articles[k]; });
      else warnings.push(`Рядок ${line} «${name}»: артикулів ${articles.length}, а кольорів ${colors.length}, на сайті показано всі артикули`);
    }

    const availableRaw = pick(row, 'available');
    products.push({
      id,
      name,
      price,
      oldPrice: parsePrice(pick(row, 'oldPrice')),
      description: pick(row, 'description'),
      nameRu: pick(row, 'nameRu'),
      descriptionRu: pick(row, 'descriptionRu'),
      images,
      available: availableRaw === '' ? true : !isNo(availableRaw),
      category: pick(row, 'category'),
      badge: pick(row, 'badge'),
      colors,
      articles,
      sort: Number(pick(row, 'sort')) || line * 1000,
    });
  });

  // Товари, яких немає в наявності, завжди в кінці списку
  products.sort((a, b) => (b.available - a.available) || a.sort - b.sort);
  return { products, warnings };
}
