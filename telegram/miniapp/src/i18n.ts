const ru = {
  title: 'Нарисуйте что-нибудь',
  send: 'Отправить',
  sending: 'Отправляю…',
  save: 'Сохранить картинку',
  undo: 'Отменить',
  clear: 'Очистить',
  eraser: 'Ластик',
  brush: 'Толщина',
  color: 'Цвет',
  emptyHint: 'Сначала нарисуйте что-нибудь',
  browserHint: 'Открыто вне Telegram: рисунок можно только сохранить.',
  notConfigured: 'Приложение ещё не настроено до конца. Сообщите об этом владельцу бота.',
  errorNetwork: 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.',
  errorLinkExpired: 'Ссылка устарела. Отправьте в чат команду /draw ещё раз.',
  errorNotMember: 'Вас нет в этом чате, поэтому отправить рисунок туда нельзя.',
  errorSession: 'Сессия устарела. Закройте окно и откройте его заново.',
  errorGeneric: 'Не получилось отправить рисунок. Попробуйте ещё раз.',
  toApp: 'Отправить и в «Рядом» партнёру',
};

export type Messages = typeof ru;

const be: Messages = {
  title: 'Намалюйце што-небудзь',
  send: 'Адправіць',
  sending: 'Адпраўляю…',
  save: 'Захаваць малюнак',
  undo: 'Адмяніць',
  clear: 'Ачысціць',
  eraser: 'Гумка',
  brush: 'Таўшчыня',
  color: 'Колер',
  emptyHint: 'Спачатку намалюйце што-небудзь',
  browserHint: 'Адкрыта па-за Telegram: малюнак можна толькі захаваць.',
  notConfigured: 'Праграма яшчэ не наладжана да канца. Паведаміце пра гэта ўладальніку бота.',
  errorNetwork: 'Няма сувязі з серверам. Праверце інтэрнэт і паспрабуйце яшчэ раз.',
  errorLinkExpired: 'Спасылка састарэла. Адпраўце ў чат каманду /draw яшчэ раз.',
  errorNotMember: 'Вас няма ў гэтым чаце, таму адправіць малюнак туды нельга.',
  errorSession: 'Сесія састарэла. Закрыйце акно і адкрыйце яго нанова.',
  errorGeneric: 'Не атрымалася адправіць малюнак. Паспрабуйце яшчэ раз.',
  toApp: 'Даслаць і ў «Побач» партнёру',
};

const en: Messages = {
  title: 'Draw something',
  send: 'Send',
  sending: 'Sending…',
  save: 'Save picture',
  undo: 'Undo',
  clear: 'Clear',
  eraser: 'Eraser',
  brush: 'Brush size',
  color: 'Color',
  emptyHint: 'Draw something first',
  browserHint: 'Opened outside Telegram: you can only save the drawing.',
  notConfigured: 'The app is not fully set up yet. Please tell the bot owner.',
  errorNetwork: 'Cannot reach the server. Check your connection and try again.',
  errorLinkExpired: 'This link has expired. Send /draw to the chat again.',
  errorNotMember: 'You are not in this chat, so the drawing cannot be sent there.',
  errorSession: 'The session has expired. Close this window and open it again.',
  errorGeneric: 'Could not send the drawing. Please try again.',
  toApp: 'Also send to my partner in Ryadom',
};

const dictionaries: Record<string, Messages> = { ru, be, en };

/**
 * Picks a dictionary for a Telegram language code. Russian when the language
 * is unknown (the first market is Belarus), English for other languages.
 */
export function messagesFor(languageCode: string | undefined): Messages {
  const base = (languageCode ?? '').toLowerCase().split('-')[0];
  if (!base) return ru;
  return dictionaries[base] ?? en;
}

/** Maps an error code from the telegram-draw function to a message key. */
export function errorKey(code: string | undefined): keyof Messages {
  if (!code) return 'errorGeneric';
  if (code.startsWith('chat_link_')) return 'errorLinkExpired';
  if (code === 'not_a_chat_member') return 'errorNotMember';
  if (code.startsWith('init_data_')) return 'errorSession';
  if (code === 'not_configured') return 'notConfigured';
  return 'errorGeneric';
}
