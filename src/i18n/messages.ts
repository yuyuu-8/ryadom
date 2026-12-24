import type { BackendErrorCode } from '../backend/types.ts';
import { plural, type Language } from './plural.ts';

const ru = {
  appName: 'Рядом',
  demoBadge: 'Демо-режим: сервер не подключён, партнёра изображает приложение.',
  loading: 'Загружаю…',
  retry: 'Повторить',
  loadFailed: 'Не получилось связаться с сервером.',

  welcomeTitle: 'Рядом, даже когда далеко',
  welcomeText: 'Отправляйте друг другу записки и рисунки — они появятся прямо на экране любимого человека.',
  nameLabel: 'Как вас зовут?',
  namePlaceholder: 'Имя, которое увидит партнёр',
  continue: 'Продолжить',

  pairTitle: 'Соединитесь с партнёром',
  pairText: 'Один из вас создаёт код, второй вводит его у себя.',
  myCodeTitle: 'Ваш код',
  createCode: 'Создать код',
  newCode: 'Создать новый код',
  codeHint: 'Продиктуйте или отправьте этот код партнёру. Он действует 1 час.',
  waitingPartner: 'Жду, когда партнёр введёт код…',
  shareCode: 'Поделиться кодом',
  shareMessage: (code: string) => `Мой код в приложении «Рядом»: ${code}`,
  enterCodeTitle: 'У меня есть код партнёра',
  enterCodePlaceholder: 'ABCD-EFGH',
  connect: 'Соединиться',

  togetherWith: (name: string) => `Вы и ${name}`,
  daysTogether: (n: number) => `${n} ${plural('ru', n, { one: 'день', few: 'дня', many: 'дней' })} вместе`,
  setDate: 'Указать, с какого дня вы вместе',
  datePlaceholder: 'ГГГГ-ММ-ДД',
  dateInvalid: 'Введите дату в формате ГГГГ-ММ-ДД, не позже сегодняшнего дня.',
  save: 'Сохранить',
  cancel: 'Отмена',
  notePlaceholder: 'Напишите что-нибудь тёплое…',
  send: 'Отправить',
  hug: 'Обнять',
  kiss: 'Поцеловать',
  sentHug: 'Обнимашки 🤗',
  sentKiss: 'Поцелуй 😘',
  emptyFeed: 'Здесь появится всё, что вы отправите друг другу.',
  widgetWaiting: 'Здесь появится записка от любимого человека',
  addWidget: 'Добавить виджет на главный экран',
  addWidgetManual: 'Нажмите и удерживайте пустое место на главном экране, выберите «Виджеты» и найдите «Рядом».',
  you: 'Вы',
  justNow: 'только что',
  minutesAgo: (n: number) => `${n} мин назад`,
  hoursAgo: (n: number) => `${n} ч назад`,

  settings: 'Настройки',
  leave: 'Разорвать связь',
  leaveConfirmTitle: 'Разорвать связь?',
  leaveConfirmText: 'Вы оба сразу потеряете доступ к общей истории. Вернуть её можно, только если в течение 7 дней вы снова соединитесь друг с другом.',
  leaveConfirm: 'Да, разорвать',

  errors: {
    invite_not_found: 'Такого кода нет или он устарел. Попросите партнёра создать новый.',
    own_invite: 'Это ваш собственный код. Его должен ввести партнёр.',
    already_paired: 'Вы или ваш партнёр уже состоите в паре.',
    too_many_attempts: 'Слишком много попыток. Подождите час и попробуйте снова.',
    date_in_future: 'Дата не может быть в будущем.',
    network: 'Нет связи с сервером. Проверьте интернет.',
    unknown: 'Что-то пошло не так. Попробуйте ещё раз.',
  } satisfies Record<BackendErrorCode, string>,
};

export type Messages = typeof ru;

const be: Messages = {
  appName: 'Побач',
  demoBadge: 'Дэма-рэжым: сервер не падключаны, партнёра паказвае праграма.',
  loading: 'Загружаю…',
  retry: 'Паўтарыць',
  loadFailed: 'Не атрымалася звязацца з серверам.',

  welcomeTitle: 'Побач, нават калі далёка',
  welcomeText: 'Дасылайце адно аднаму запіскі і малюнкі — яны з’явяцца проста на экране каханага чалавека.',
  nameLabel: 'Як вас завуць?',
  namePlaceholder: 'Імя, якое ўбачыць партнёр',
  continue: 'Працягнуць',

  pairTitle: 'Злучыцеся з партнёрам',
  pairText: 'Адзін з вас стварае код, другі ўводзіць яго ў сябе.',
  myCodeTitle: 'Ваш код',
  createCode: 'Стварыць код',
  newCode: 'Стварыць новы код',
  codeHint: 'Прадыктуйце або дашліце гэты код партнёру. Ён дзейнічае 1 гадзіну.',
  waitingPartner: 'Чакаю, калі партнёр увядзе код…',
  shareCode: 'Падзяліцца кодам',
  shareMessage: (code: string) => `Мой код у праграме «Побач»: ${code}`,
  enterCodeTitle: 'У мяне ёсць код партнёра',
  enterCodePlaceholder: 'ABCD-EFGH',
  connect: 'Злучыцца',

  togetherWith: (name: string) => `Вы і ${name}`,
  daysTogether: (n: number) => `${n} ${plural('be', n, { one: 'дзень', few: 'дні', many: 'дзён' })} разам`,
  setDate: 'Пазначыць, з якога дня вы разам',
  datePlaceholder: 'ГГГГ-ММ-ДД',
  dateInvalid: 'Увядзіце дату ў фармаце ГГГГ-ММ-ДД, не пазней за сённяшні дзень.',
  save: 'Захаваць',
  cancel: 'Скасаваць',
  notePlaceholder: 'Напішыце што-небудзь цёплае…',
  send: 'Адправіць',
  hug: 'Абняць',
  kiss: 'Пацалаваць',
  sentHug: 'Абдымкі 🤗',
  sentKiss: 'Пацалунак 😘',
  emptyFeed: 'Тут з’явіцца ўсё, што вы дашляце адно аднаму.',
  widgetWaiting: 'Тут з’явіцца запіска ад каханага чалавека',
  addWidget: 'Дадаць віджэт на галоўны экран',
  addWidgetManual: 'Націсніце і ўтрымлівайце пустое месца на галоўным экране, выберыце «Віджэты» і знайдзіце «Побач».',
  you: 'Вы',
  justNow: 'толькі што',
  minutesAgo: (n: number) => `${n} хв таму`,
  hoursAgo: (n: number) => `${n} г таму`,

  settings: 'Налады',
  leave: 'Разарваць сувязь',
  leaveConfirmTitle: 'Разарваць сувязь?',
  leaveConfirmText: 'Вы абое адразу страціце доступ да агульнай гісторыі. Вярнуць яе можна, толькі калі на працягу 7 дзён вы зноў злучыцеся адно з адным.',
  leaveConfirm: 'Так, разарваць',

  errors: {
    invite_not_found: 'Такога кода няма або ён састарэў. Папрасіце партнёра стварыць новы.',
    own_invite: 'Гэта ваш уласны код. Яго павінен увесці партнёр.',
    already_paired: 'Вы або ваш партнёр ужо знаходзіцеся ў пары.',
    too_many_attempts: 'Занадта шмат спроб. Пачакайце гадзіну і паспрабуйце зноў.',
    date_in_future: 'Дата не можа быць у будучыні.',
    network: 'Няма сувязі з серверам. Праверце інтэрнэт.',
    unknown: 'Нешта пайшло не так. Паспрабуйце яшчэ раз.',
  },
};

const en: Messages = {
  appName: 'Ryadom',
  demoBadge: 'Demo mode: no server connected, the app plays your partner.',
  loading: 'Loading…',
  retry: 'Try again',
  loadFailed: 'Could not reach the server.',

  welcomeTitle: 'Close, even when far apart',
  welcomeText: 'Send each other notes and drawings — they appear right on your partner’s screen.',
  nameLabel: 'What is your name?',
  namePlaceholder: 'The name your partner will see',
  continue: 'Continue',

  pairTitle: 'Connect with your partner',
  pairText: 'One of you creates a code, the other enters it.',
  myCodeTitle: 'Your code',
  createCode: 'Create a code',
  newCode: 'Create a new code',
  codeHint: 'Read or send this code to your partner. It works for 1 hour.',
  waitingPartner: 'Waiting for your partner to enter the code…',
  shareCode: 'Share the code',
  shareMessage: (code: string) => `My code in the Ryadom app: ${code}`,
  enterCodeTitle: 'I have my partner’s code',
  enterCodePlaceholder: 'ABCD-EFGH',
  connect: 'Connect',

  togetherWith: (name: string) => `You and ${name}`,
  daysTogether: (n: number) => `${n} ${plural('en', n, { one: 'day', many: 'days' })} together`,
  setDate: 'Set the day you got together',
  datePlaceholder: 'YYYY-MM-DD',
  dateInvalid: 'Enter a date as YYYY-MM-DD, not later than today.',
  save: 'Save',
  cancel: 'Cancel',
  notePlaceholder: 'Write something warm…',
  send: 'Send',
  hug: 'Hug',
  kiss: 'Kiss',
  sentHug: 'A hug 🤗',
  sentKiss: 'A kiss 😘',
  emptyFeed: 'Everything you send each other will appear here.',
  widgetWaiting: 'A note from your partner will appear here',
  addWidget: 'Add the widget to your home screen',
  addWidgetManual: 'Touch and hold an empty spot on your home screen, choose Widgets and find Ryadom.',
  you: 'You',
  justNow: 'just now',
  minutesAgo: (n: number) => `${n} min ago`,
  hoursAgo: (n: number) => `${n} h ago`,

  settings: 'Settings',
  leave: 'Disconnect',
  leaveConfirmTitle: 'Disconnect?',
  leaveConfirmText: 'You will both lose access to your shared history at once. It comes back only if the two of you connect again within 7 days.',
  leaveConfirm: 'Yes, disconnect',

  errors: {
    invite_not_found: 'No such code, or it has expired. Ask your partner to create a new one.',
    own_invite: 'This is your own code. Your partner has to enter it.',
    already_paired: 'You or your partner are already in a couple.',
    too_many_attempts: 'Too many attempts. Wait an hour and try again.',
    date_in_future: 'The date cannot be in the future.',
    network: 'Cannot reach the server. Check your connection.',
    unknown: 'Something went wrong. Please try again.',
  },
};

export const messages: Record<Language, Messages> = { ru, be, en };

/** "just now", "5 min ago", "3 h ago", then a short date. */
export function relativeTime(t: Messages, language: Language, iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return t.justNow;
  if (minutes < 60) return t.minutesAgo(minutes);
  if (minutes < 24 * 60) return t.hoursAgo(Math.floor(minutes / 60));
  const day = String(then.getDate()).padStart(2, '0');
  const month = String(then.getMonth() + 1).padStart(2, '0');
  return language === 'en' ? `${month}/${day}` : `${day}.${month}`;
}
