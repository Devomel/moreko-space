import { mkdir, writeFile, copyFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif', 'image/svg+xml': 'svg' };

// Завантажує фото під час збірки й кладе у dist/img/p/, щоб їх віддавав Cloudflare,
// а не Google Drive (Drive обмежує кількість переглядів і повільний).
// Кешує файли у .cache/img між збірками. Якщо скачати не вдалось, лишає зовнішнє посилання.
export async function localizeImages(products, { distDir, cacheDir, sample }) {
  const outDir = path.join(distDir, 'img', 'p');
  await mkdir(outDir, { recursive: true });
  await mkdir(cacheDir, { recursive: true });
  const warnings = [];

  for (const p of products) {
    const local = [];
    for (const [i, url] of p.images.entries()) {
      // Локальні файли з папки static (наприклад, /img/sample/1.svg) лишаємо як є.
      if (url.startsWith('/')) { local.push(url); continue; }
      if (sample) { local.push(url); continue; }
      try {
        const key = createHash('sha1').update(url).digest('hex').slice(0, 16);
        let cached = null;
        for (const ext of Object.values(EXT)) {
          const f = path.join(cacheDir, `${key}.${ext}`);
          try { await access(f); cached = f; break; } catch {}
        }
        if (!cached) {
          const res = await fetch(url, { redirect: 'follow' });
          const type = (res.headers.get('content-type') || '').split(';')[0].trim();
          if (!res.ok || !EXT[type]) throw new Error(`HTTP ${res.status}, ${type || 'невідомий тип'}`);
          cached = path.join(cacheDir, `${key}.${EXT[type]}`);
          await writeFile(cached, Buffer.from(await res.arrayBuffer()));
        }
        const name = `${p.id}-${i + 1}${path.extname(cached)}`;
        await copyFile(cached, path.join(outDir, name));
        local.push(`/img/p/${name}`);
      } catch (e) {
        warnings.push(`Фото «${p.name}» не скачано (${e.message}), використано зовнішнє посилання: ${url}`);
        local.push(url);
      }
    }
    p.images = local;
  }
  return warnings;
}
