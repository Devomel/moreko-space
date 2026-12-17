/**
 * Ліди moReko: Google Таблиця + Telegram.
 *
 * Що робить:
 *  - doPost: сайт (functions/api/order.js) надсилає сюди кожне замовлення. Скрипт дописує рядок
 *    на аркуш «Ліди» й одразу пересилає його в Telegram.
 *  - handleEdit (встановлюваний тригер onEdit): якщо менеджер додав лід вручну (вписав ім'я і телефон),
 *    скрипт пересилає його в Telegram. Щоб надіслати рядок повторно, очистіть клітинку в колонці «Telegram».
 *  - sendPending (раз на 10 хв): повторно надсилає рядки, які не вдалося надіслати (статус «⚠️»).
 *
 * Чому не можна покладатися лише на onEdit: Google запускає onEdit тільки на правки людини в інтерфейсі.
 * Рядки, які дописує скрипт або API (а саме так приходять ліди із сайту), onEdit не запускають.
 * Тому ліди із сайту пересилаються в doPost, а onEdit обробляє ручні рядки.
 *
 * ВАЖЛИВО: тримайте ліди в ОКРЕМІЙ приватній таблиці, не в таблиці товарів.
 * Таблиця товарів відкрита «усім, хто має посилання», тож будь-хто зміг би прочитати аркуш з телефонами клієнтів.
 *
 * Встановлення: див. README.md, розділ «Ліди в Telegram і Google Таблицю».
 */

// Для окремого (не прив'язаного до таблиці) проєкту вкажіть ID таблиці лідів.
// У скрипті, створеному через «Розширення → Apps Script» самої таблиці, лишіть порожнім.
var SPREADSHEET_ID = '';
// Токен можна вписати тут для одноразового запуску setupFromEditor(); він переноситься у властивості скрипту.
// НЕ комітьте токен у репозиторій.
var TELEGRAM_BOT_TOKEN_INIT = '';
// Необов'язково: id групи вручну (наприклад -1001234567890). Якщо порожньо, скрипт сам знайде групу, куди додано бота.
var TELEGRAM_CHAT_ID_INIT = '';

var SHEET_NAME = 'Ліди';
var HEADERS = ['Дата', 'Номер', 'Тип', "Ім'я", 'Телефон', 'Email', 'Місто', 'Доставка', 'Адреса', 'Оплата', 'Товари', 'Сума, грн', 'Коментар', 'Telegram'];
var COL = {};
HEADERS.forEach(function (h, i) { COL[h] = i + 1; });

var props = function () { return PropertiesService.getScriptProperties(); };

function ss_() {
  return (SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : null) || SpreadsheetApp.getActive();
}

// У таблиці показує вікно, а при запуску з редактора Apps Script пише в журнал виконання.
function say_(title, text) {
  try { SpreadsheetApp.getUi().alert(title, text, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { Logger.log(title + '\n' + text); }
}

// ---------- Меню ----------

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Ліди')
    .addItem('1. Налаштувати Telegram', 'setup')
    .addItem('Надіслати ненадіслані ліди', 'sendPendingWithAlert')
    .addItem('Надіслати тестовий лід', 'sendTestLead')
    .addSeparator()
    .addItem('Показати секрет для сайту (LEADS_SECRET)', 'showSecret')
    .addToUi();
}

// Майстер: токен → chat id → аркуш → тригери → тестове повідомлення.
function setup() {
  var ui = SpreadsheetApp.getUi();
  var p = props();

  var token = p.getProperty('TELEGRAM_BOT_TOKEN');
  var ask = ui.prompt('Telegram-бот',
    (token ? 'Токен уже збережено. Залиште поле порожнім, щоб не змінювати, або вставте новий.\n\n' : '') +
    'Вставте токен бота від @BotFather:', ui.ButtonSet.OK_CANCEL);
  if (ask.getSelectedButton() !== ui.Button.OK) return;
  var entered = ask.getResponseText().trim();
  if (entered) token = entered;
  if (!token) { ui.alert('Токен не вказано.'); return; }

  configure_(token);
}

// Налаштування без вікон: запустіть цю функцію в редакторі Apps Script (кнопка «Виконати»).
// Токен береться з TELEGRAM_BOT_TOKEN_INIT або з уже збережених властивостей.
function setupFromEditor() {
  var token = TELEGRAM_BOT_TOKEN_INIT || props().getProperty('TELEGRAM_BOT_TOKEN');
  if (!token) { say_('Немає токена', 'Впишіть токен у TELEGRAM_BOT_TOKEN_INIT і запустіть ще раз.'); return; }
  configure_(token);
}

function configure_(token) {
  var p = props();
  var me = tg_('getMe', {}, token);
  if (!me.ok) { say_('Помилка', 'Токен не підходить: ' + (me.description || 'помилка Telegram')); return; }
  p.setProperty('TELEGRAM_BOT_TOKEN', token);

  var chatId = pickChat_(token, me.result.username);
  if (!chatId) return;
  p.setProperty('TELEGRAM_CHAT_ID', String(chatId));

  if (!p.getProperty('LEADS_SECRET')) p.setProperty('LEADS_SECRET', Utilities.getUuid());

  getSheet_();
  installTriggers_();

  var test = tg_('sendMessage', { chat_id: chatId, text: '✅ Бот підключено до таблиці лідів moReko. Сюди приходитимуть нові замовлення.' });
  say_('Готово',
    'Бот @' + me.result.username + ' надсилатиме ліди в чат ' + chatId + (test.ok ? ' (тестове повідомлення вже там).' : ' (тестове повідомлення не пройшло: ' + test.description + ').') + '\n\n' +
    'Тригери встановлено: onEdit (ручні ліди) і перевірка ненадісланих раз на 10 хв.\n\n' +
    'Далі: «Розгорнути → Нове розгортання → Вебзастосунок» (від імені: Я, доступ: Усі), а URL вебзастосунку й секрет ' +
    'нижче вкажіть у Cloudflare Pages як LEADS_WEBHOOK_URL і LEADS_SECRET.\n\nLEADS_SECRET: ' + p.getProperty('LEADS_SECRET'));
}

function showSecret() {
  say_('LEADS_SECRET', props().getProperty('LEADS_SECRET') || 'Спершу запустіть налаштування.');
}

function installTriggers_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['handleEdit', 'sendPending'].indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('handleEdit').forSpreadsheet(ss_()).onEdit().create();
  ScriptApp.newTrigger('sendPending').timeBased().everyMinutes(10).create();
}

// ---------- Прийом лідів із сайту ----------

function doPost(e) {
  var data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad json' }); }
  var secret = props().getProperty('LEADS_SECRET');
  if (!secret || data.secret !== secret) return json_({ ok: false, error: 'forbidden' });

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = getSheet_();
    sheet.appendRow(leadToRow_(data.lead || {}));
    var row = sheet.getLastRow();
    var sent = sendRow_(sheet, row, false);
    return json_({ ok: true, row: row, telegram: sent });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return json_({ ok: true, service: 'moreko-leads' });
}

// ---------- Тригери ----------

// Встановлюваний тригер onEdit (не перейменовуйте на onEdit: простий тригер не має права на UrlFetchApp).
function handleEdit(e) {
  var range = e && e.range;
  if (!range) return;
  var sheet = range.getSheet();
  if (sheet.getName() !== SHEET_NAME) return;

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return;
  try {
    var first = Math.max(2, range.getRow());
    var last = range.getLastRow();
    for (var r = first; r <= last; r++) sendRow_(sheet, r, false);
  } finally {
    lock.releaseLock();
  }
}

// Раз на 10 хв: нові ручні рядки, пропущені onEdit, і рядки з помилкою відправки.
function sendPending() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return 0;
  try {
    var sheet = getSheet_();
    var count = 0;
    for (var r = 2; r <= sheet.getLastRow(); r++) if (sendRow_(sheet, r, true)) count++;
    return count;
  } finally {
    lock.releaseLock();
  }
}

function sendPendingWithAlert() {
  say_('Ліди', 'Надіслано лідів: ' + sendPending());
}

function sendTestLead() {
  var sheet = getSheet_();
  sheet.appendRow(leadToRow_({
    orderId: 'TEST-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HHmmss'),
    type: 'Тест', name: 'Тестовий клієнт', phone: '+380 00 000 00 00', city: 'Київ',
    delivery: 'Нова пошта — до відділення або поштомату', address: 'Відділення №1',
    payment: 'Оплата при отриманні', items: [{ name: 'Тестовий товар', qty: 1, price: 100, sum: 100 }], total: 100,
    comment: 'Перевірка зв’язку з Telegram',
  }));
  var ok = sendRow_(sheet, sheet.getLastRow(), false);
  say_('Тестовий лід', ok ? 'Надіслано в Telegram.' : 'Не вдалося надіслати, дивіться колонку «Telegram».');
}

// ---------- Робота з рядками ----------

function getSheet_() {
  var ss = ss_();
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME, 0);
  if (sheet.getLastRow() === 0 || sheet.getRange(1, 1).getValue() !== HEADERS[0]) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold').setBackground('#ecebe5');
    sheet.setFrozenRows(1);
    sheet.getRange(2, COL['Дата'], sheet.getMaxRows() - 1, 1).setNumberFormat('dd.MM.yyyy HH:mm');
    sheet.setColumnWidth(COL['Товари'], 280);
    sheet.setColumnWidth(COL['Коментар'], 220);
  }
  return sheet;
}

// Захист від формул: значення з = + - @ на початку записуємо як текст.
function safe_(v) {
  var s = v == null ? '' : String(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
// Телефон і номер завжди текстом, інакше Таблиця з'їсть «+» чи нуль на початку.
function text_(v) {
  var s = v == null ? '' : String(v);
  return s ? "'" + s : '';
}

function leadToRow_(l) {
  var items = (l.items || []).map(function (i) { return i.name + ' × ' + i.qty + ' = ' + i.sum + ' грн'; }).join('\n');
  var row = [];
  row[COL['Дата'] - 1] = new Date();
  row[COL['Номер'] - 1] = text_(l.orderId);
  row[COL['Тип'] - 1] = safe_(l.type || 'Сайт');
  row[COL["Ім'я"] - 1] = safe_(l.name);
  row[COL['Телефон'] - 1] = text_(l.phone);
  row[COL['Email'] - 1] = safe_(l.email);
  row[COL['Місто'] - 1] = safe_(l.city);
  row[COL['Доставка'] - 1] = safe_(l.delivery);
  row[COL['Адреса'] - 1] = safe_(l.address);
  row[COL['Оплата'] - 1] = safe_(l.payment);
  row[COL['Товари'] - 1] = safe_(items);
  row[COL['Сума, грн'] - 1] = Number(l.total) || '';
  row[COL['Коментар'] - 1] = safe_(l.comment);
  row[COL['Telegram'] - 1] = '';
  return row;
}

// Надсилає рядок у Telegram, якщо в ньому є ім'я й телефон, а статус порожній
// (або «⚠️», якщо retryErrors). Повертає true, якщо надіслано зараз.
function sendRow_(sheet, r, retryErrors) {
  var values = sheet.getRange(r, 1, 1, HEADERS.length).getValues()[0];
  var v = {};
  HEADERS.forEach(function (h, i) { v[h] = values[i]; });

  var status = String(v['Telegram'] || '');
  if (status && !(retryErrors && status.indexOf('⚠️') === 0)) return false;
  if (!String(v["Ім'я"]).trim() || !String(v['Телефон']).trim()) return false;

  // Ручний рядок: заповнюємо дату й тип, якщо порожні
  if (!v['Дата']) { v['Дата'] = new Date(); sheet.getRange(r, COL['Дата']).setValue(v['Дата']); }
  if (!v['Тип']) { v['Тип'] = 'Вручну'; sheet.getRange(r, COL['Тип']).setValue(v['Тип']); }

  var res = tg_('sendMessage', { chat_id: props().getProperty('TELEGRAM_CHAT_ID'), text: formatLead_(v), parse_mode: 'HTML', disable_web_page_preview: true });
  var now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd.MM HH:mm');
  sheet.getRange(r, COL['Telegram']).setValue(res.ok ? '✅ ' + now : '⚠️ ' + now + ': ' + (res.description || 'помилка'));
  return !!res.ok;
}

function formatLead_(v) {
  var h = function (s) { return String(s == null ? '' : s).replace(/^'/, '').replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); };
  var quick = String(v['Тип']).indexOf('один клік') !== -1;
  var title = quick ? '⚡ Покупка в один клік' : String(v['Тип']) === 'Вручну' ? '📝 Лід (додано вручну)' : String(v['Тип']) === 'Тест' ? '🧪 Тестовий лід' : '🛒 Нове замовлення';
  var lines = [
    '<b>' + title + (v['Номер'] ? ' ' + h(v['Номер']) : '') + '</b>',
    '',
  ];
  if (v['Товари']) lines.push(h(v['Товари']).split('\n').map(function (l) { return '• ' + l; }).join('\n'));
  if (v['Сума, грн']) lines.push('<b>Разом: ' + h(v['Сума, грн']) + ' грн</b>');
  lines.push('');
  lines.push('👤 ' + h(v["Ім'я"]));
  lines.push('📞 ' + h(v['Телефон']));
  if (v['Email']) lines.push('✉️ ' + h(v['Email']));
  if (quick) lines.push('☎️ Передзвоніть, щоб уточнити доставку й оплату');
  else if (v['Місто'] || v['Адреса']) lines.push('🚚 ' + [v['Доставка'], [v['Місто'], v['Адреса']].filter(String).join(', ')].filter(String).map(h).join(': '));
  if (v['Оплата'] && !quick) lines.push('💳 ' + h(v['Оплата']));
  if (v['Коментар']) lines.push('💬 ' + h(v['Коментар']));
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').slice(0, 4000);
}

// ---------- Telegram ----------

function tg_(method, payload, token) {
  token = token || props().getProperty('TELEGRAM_BOT_TOKEN');
  if (!token) return { ok: false, description: 'не задано токен бота' };
  try {
    var res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true,
    });
    return JSON.parse(res.getContentText());
  } catch (err) {
    return { ok: false, description: String(err) };
  }
}

// Вибір чату для лідів: лише ГРУПА (особисті чати з ботом ігноруються).
// 1) TELEGRAM_CHAT_ID_INIT, якщо задано вручну;
// 2) групи з getUpdates: одна — береться одразу, кілька — питаємо номер (або беремо останню, якщо вікон немає);
// 3) раніше збережена група.
function pickChat_(token, botName) {
  if (TELEGRAM_CHAT_ID_INIT) return String(TELEGRAM_CHAT_ID_INIT);

  var updates = tg_('getUpdates', { allowed_updates: ['message', 'my_chat_member', 'channel_post'] }, token);
  var saved = props().getProperty('TELEGRAM_CHAT_ID');
  if (!updates.ok) {
    if (saved && Number(saved) < 0) return saved;
    say_('Не вдалося прочитати чати бота', 'Telegram відповів: ' + (updates.description || 'помилка') +
      (updates.error_code === 409 ? '\nУ бота встановлено webhook: видаліть його (deleteWebhook) або впишіть id групи в TELEGRAM_CHAT_ID_INIT.' : ''));
    return null;
  }
  var groups = listChats_(updates).filter(function (c) { return c.type === 'group' || c.type === 'supergroup'; });

  if (!groups.length) {
    if (saved && Number(saved) < 0) return saved;
    say_('Бот не бачить групу',
      'Додайте бота @' + botName + ' у групу менеджерів і напишіть у ній команду /start@' + botName + '.\n' +
      'Звичайні повідомлення бот у групі може не бачити (режим приватності), а команду бачить завжди.\n' +
      'Telegram зберігає ці події лише 24 години, тож одразу після цього знову запустіть налаштування.\n\n' +
      'Особистий чат з ботом навмисно не використовується.');
    return null;
  }
  if (groups.length === 1) return String(groups[0].id);

  var list = groups.map(function (g, i) { return (i + 1) + '. ' + g.title + ' (' + g.id + ')'; }).join('\n');
  try {
    var ui = SpreadsheetApp.getUi();
    var ans = ui.prompt('Оберіть групу для лідів', list + '\n\nВведіть номер:', ui.ButtonSet.OK_CANCEL);
    if (ans.getSelectedButton() !== ui.Button.OK) return null;
    var n = parseInt(ans.getResponseText(), 10);
    if (!(n >= 1 && n <= groups.length)) { say_('Помилка', 'Немає групи з номером ' + ans.getResponseText()); return null; }
    return String(groups[n - 1].id);
  } catch (e) {
    // Запуск з редактора: без вікон беремо групу з найсвіжішою подією, список пишемо в журнал
    Logger.log('Знайдено кілька груп, обрано першу. Щоб обрати іншу, впишіть її id у TELEGRAM_CHAT_ID_INIT:\n' + list);
    return String(groups[0].id);
  }
}

// Унікальні чати з getUpdates, від найсвіжішого. Враховує перетворення групи на супергрупу (migrate_to_chat_id)
// і пропускає чати, звідки бота видалили.
function listChats_(updates) {
  var seen = {}, out = [], gone = {};
  var list = (updates && updates.result) || [];
  for (var i = list.length - 1; i >= 0; i--) {
    var u = list[i];
    var m = u.message || u.channel_post || u.my_chat_member || u.edited_message;
    if (!m || !m.chat) continue;
    var chat = m.chat;
    if (m.migrate_to_chat_id) {
      // Група стала супергрупою: старий id більше не працює, беремо новий
      gone[chat.id] = true;
      chat = { id: m.migrate_to_chat_id, type: 'supergroup', title: chat.title };
    }
    if (u.my_chat_member && ['left', 'kicked'].indexOf(u.my_chat_member.new_chat_member.status) !== -1) { if (!seen[chat.id]) gone[chat.id] = true; continue; }
    if (seen[chat.id] || gone[chat.id]) continue;
    seen[chat.id] = true;
    out.push({ id: chat.id, type: chat.type, title: chat.title || chat.username || chat.first_name || String(chat.id) });
  }
  return out;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
