/**
 * Кнопка «Сайт → Опублікувати зміни» у Google Таблиці.
 * Викликає Deploy Hook Cloudflare Pages: Cloudflare заново збирає сайт із таблиці.
 *
 * Встановлення:
 * 1. У таблиці: Розширення → Apps Script, вставте цей код, збережіть.
 * 2. Налаштування проєкту (шестерня) → Властивості скрипту → додайте
 *    DEPLOY_HOOK_URL = https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/...
 * 3. Оновіть таблицю: з'явиться меню «Сайт».
 * 4. (Необов'язково) Запустіть installDailyTrigger один раз, щоб сайт перезбирався щоночі.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Сайт')
    .addItem('Опублікувати зміни', 'publishSite')
    .addToUi();
}

function publishSite() {
  var url = PropertiesService.getScriptProperties().getProperty('DEPLOY_HOOK_URL');
  var ui = SpreadsheetApp.getUi();
  if (!url) {
    ui.alert('Не задано DEPLOY_HOOK_URL у властивостях скрипту.');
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
  var url = PropertiesService.getScriptProperties().getProperty('DEPLOY_HOOK_URL');
  if (url) UrlFetchApp.fetch(url, { method: 'post', muteHttpExceptions: true });
}

function installDailyTrigger() {
  ScriptApp.newTrigger('publishSiteSilently').timeBased().everyDays(1).atHour(4).create();
}
