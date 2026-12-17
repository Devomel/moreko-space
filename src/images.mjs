import { mkdir, writeFile, copyFile, access, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { availableParallelism } from 'node:os';

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif', 'image/svg+xml': 'svg' };

// Ширини, у які стискаємо кожне фото (px). Браузер сам вибирає потрібну через srcset.
const WIDTHS = [200, 400, 700, 1040];
const AVIF = { quality: 50, effort: 2 };
const WEBP = { quality: 76, effort: 4 };
const JPEG = { quality: 80, mozjpeg: true };

// url головного фото (JPEG) → { w, h, avif: [[url, w]], webp: [[url, w]], thumb }
const variants = new Map();
export const imageVariants = (url) => variants.get(url);

async function loadSharp() {
  try { return (await import('sharp')).default; } catch { return null; }
}

// Власні оригінали: /img/src/<файл> на будь-якому з наших доменів або відносним шляхом
const OWN_SRC = /^(?:https?:\/\/(?:[\w-]+\.)?(?:moreko-space\.pages\.dev|moreko\.space))?\/img\/src\/([^?#]+)$/;

const exists = (f) => access(f).then(() => true, () => false);

// Завантажує фото під час збірки, стискає в AVIF/WebP кількох розмірів і кладе у dist/img/p/.
// Файли мають хеш у назві, тому їх можна кешувати назавжди (див. static/_headers).
// Оригінали й готові варіанти кешуються в .cache/img між збірками.
// Якщо скачати не вдалось, лишає зовнішнє посилання. Якщо немає sharp, копіює оригінал.
export async function localizeImages(products, { distDir, cacheDir, staticDir, sample }) {
  const outDir = path.join(distDir, 'img', 'p');
  await mkdir(outDir, { recursive: true });
  await mkdir(cacheDir, { recursive: true });
  const warnings = [];
  const sharp = sample ? null : await loadSharp();
  if (!sample && !sharp) warnings.push('Пакет sharp не встановлено: фото не стиснуто (npm install)');

  // Фото обробляються паралельно (кодування AVIF/WebP найдовше), порядок у p.images зберігається
  const jobs = products.flatMap((p) => p.images.map((url, i) => ({ p, url, i })));
  const done = new Map();
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      done.set(job, await processOne(job));
    }
  };
  await Promise.all(Array.from({ length: Math.max(2, Math.min(6, availableParallelism())) }, worker));
  for (const p of products) p.images = jobs.filter((j) => j.p === p).map((j) => done.get(j));
  return warnings;

  async function processOne({ p, url, i }) {
      if (sample) return url;
      // Оригінали, що лежать у репозиторії (static/img/src/), беремо з диска, без мережі.
      // У таблиці вони записані як https://moreko-space.pages.dev/img/src/... або /img/src/...
      const own = url.match(OWN_SRC);
      // Інші локальні файли з папки static (наприклад, /img/sample/1.svg) лишаємо як є.
      if (!own && url.startsWith('/')) return url;
      try {
        const key = createHash('sha1').update(url).digest('hex').slice(0, 16);
        let cached = own ? path.join(staticDir, 'img', 'src', decodeURIComponent(own[1])) : null;
        if (own && own[1].includes('..')) throw new Error('недопустимий шлях');
        if (cached && !(await exists(cached))) throw new Error(`немає файлу static/img/src/${own[1]}`);
        if (!cached) for (const ext of Object.values(EXT)) {
          const f = path.join(cacheDir, `${key}.${ext}`);
          if (await exists(f)) { cached = f; break; }
        }
        if (!cached) {
          const res = await fetch(url, { redirect: 'follow' });
          const type = (res.headers.get('content-type') || '').split(';')[0].trim();
          if (!res.ok || !EXT[type]) throw new Error(`HTTP ${res.status}, ${type || 'невідомий тип'}`);
          cached = path.join(cacheDir, `${key}.${EXT[type]}`);
          await writeFile(cached, Buffer.from(await res.arrayBuffer()));
        }

        const ext = path.extname(cached);
        if (!sharp || ext === '.svg' || ext === '.gif') {
          const name = `${p.id}-${i + 1}${ext}`;
          await copyFile(cached, path.join(outDir, name));
          return `/img/p/${name}`;
        }

        const src = await readFile(cached);
        const hash = createHash('sha1').update(src).digest('hex').slice(0, 8);
        const meta = await sharp(src).metadata();
        const widths = WIDTHS.filter((w) => w < meta.width);
        if (!widths.length || widths[widths.length - 1] < Math.min(meta.width, WIDTHS[WIDTHS.length - 1])) widths.push(Math.min(meta.width, WIDTHS[WIDTHS.length - 1]));
        const base = `${p.id}-${i + 1}-${hash}`;

        // Готуємо (або беремо з кешу) один файл
        const make = async (name, pipeline) => {
          const c = path.join(cacheDir, 'v', name);
          if (!(await exists(c))) {
            await mkdir(path.dirname(c), { recursive: true });
            await writeFile(c, await pipeline().toBuffer());
          }
          await copyFile(c, path.join(outDir, name));
          return `/img/p/${name}`;
        };

        const v = { w: 0, h: 0, avif: [], webp: [] };
        await Promise.all(widths.map(async (w, k) => {
          const resized = () => sharp(src).resize({ width: w, withoutEnlargement: true });
          v.avif[k] = [await make(`${base}-${w}.avif`, () => resized().avif(AVIF)), w];
          v.webp[k] = [await make(`${base}-${w}.webp`, () => resized().webp(WEBP)), w];
        }));
        const maxW = widths[widths.length - 1];
        v.w = maxW;
        v.h = Math.round((meta.height / meta.width) * maxW);
        v.thumb = v.webp[0][0];
        // JPEG для og:image, фіду Merchant і посилання «відкрити в повному розмірі»
        const jpg = await make(`${base}-${maxW}.jpg`, () =>
          sharp(src).resize({ width: maxW, withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg(JPEG));
        variants.set(jpg, v);
        return jpg;
      } catch (e) {
        warnings.push(`Фото «${p.name}» не скачано (${e.message}), використано зовнішнє посилання: ${url}`);
        return url;
      }
  }
}
