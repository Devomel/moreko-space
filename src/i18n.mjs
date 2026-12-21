// Мови сайту. Українська в корені (/), інші під префіксом (/ru/).
// Шаблони пишуть українські рядки як є і обгортають їх у L(); для інших мов переклад береться
// зі словника content/i18n/<мова>.json → ui (ключ = український рядок). Усі внутрішні посилання
// в шаблонах задаються без префікса й проходять через u().

export const LANGS = ['uk', 'ru'];
export const LANG_LABELS = { uk: 'UA', ru: 'RU' };

let dict = {};
let prefix = '';
const missing = new Set();
export let lang = 'uk';

export function setLocale(l, ui = {}) {
  lang = l;
  dict = ui;
  prefix = l === 'uk' ? '' : `/${l}`;
}

export const prefixFor = (l) => (l === 'uk' ? '' : `/${l}`);

// L('Протягом {n} днів', { n: 14 })
export function L(s, vars) {
  let r = s;
  if (lang !== 'uk') {
    if (Object.prototype.hasOwnProperty.call(dict, s)) r = dict[s];
    else missing.add(s);
  }
  return vars ? r.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : r;
}

// Внутрішнє посилання з префіксом мови. Файли (фото, CSS, JS, фід) не чіпаємо.
const SHARED = /^\/(img|styles\.css|app\.js|favicon|api)\b/;
export const u = (p, l) => {
  const pre = l ? prefixFor(l) : prefix;
  return typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') && !SHARED.test(p) ? pre + p : p;
};

export const missingStrings = () => [...missing];
