/**
 * Кнопка «Сайт → Опублікувати зміни» у Google Таблиці.
 * Викликає Deploy Hook Cloudflare Pages: Cloudflare заново збирає сайт із таблиці.
 *
 * Встановлення:
 * 1. У таблиці: Розширення → Apps Script, вставте цей код, збережіть.
 * 2. Вставте посилання Deploy Hook у DEPLOY_HOOK_URL нижче
 *    (або: Налаштування проєкту → Властивості скрипту → DEPLOY_HOOK_URL, тоді тут лишіть порожнім).
 *    Не комітьте посилання в репозиторій: хто його знає, той може запускати збірки.
 * 3. Оновіть таблицю: з'явиться меню «Сайт».
 * 4. (Необов'язково) Запустіть installDailyTrigger один раз, щоб сайт перезбирався щоночі.
 */

var DEPLOY_HOOK_URL = '';

function hookUrl_() {
  return DEPLOY_HOOK_URL || PropertiesService.getScriptProperties().getProperty('DEPLOY_HOOK_URL');
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Сайт')
    .addItem('Опублікувати зміни', 'publishSite')
    .addToUi();
}

function publishSite() {
  var url = hookUrl_();
  var ui = SpreadsheetApp.getUi();
  if (!url) {
    ui.alert('Не задано DEPLOY_HOOK_URL (у коді або у властивостях скрипту).');
    return;
  }
  var res = UrlFetchApp.fetch(url, { method: 'post', muteHttpExceptions: true });
  if (res.getResponseCode() === 200) {
    ui.alert('Готово! Сайт оновиться приблизно за 1–2 хвилини.');
  } else {
    ui.alert('Помилка ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
  }
}

// Для автоматичної нічної збірки (без вікон-повідомлень).
function publishSiteSilently() {
  var url = hookUrl_();
  if (url) UrlFetchApp.fetch(url, { method: 'post', muteHttpExceptions: true });
}

function installDailyTrigger() {
  ScriptApp.newTrigger('publishSiteSilently').timeBased().everyDays(1).atHour(4).create();
}
