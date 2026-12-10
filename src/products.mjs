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
};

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

    const availableRaw = pick(row, 'available');
    products.push({
      id,
      name,
      price,
      oldPrice: parsePrice(pick(row, 'oldPrice')),
      description: pick(row, 'description'),
      images,
      available: availableRaw === '' ? true : !isNo(availableRaw),
      category: pick(row, 'category'),
      badge: pick(row, 'badge'),
      sort: Number(pick(row, 'sort')) || line * 1000,
    });
  });

  // Товари, яких немає в наявності, завжди в кінці списку
  products.sort((a, b) => (b.available - a.available) || a.sort - b.sort);
  return { products, warnings };
}
