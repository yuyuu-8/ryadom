// Texts of what a couple does together over time: memories, the question of
// the day.

import { plural } from './plural.ts';

const ru = {
  memories: 'Воспоминания',
  memoriesEmptyDay: 'В этот день вы ничего не отправляли.',
  memoriesPickDay: 'Дни с записями отмечены. Нажмите на день, чтобы увидеть, что вы отправляли.',
  memoryYearsAgo: (n: number) => (n === 1 ? 'В этот день год назад' : `В этот день ${n} ${plural('ru', n, { one: 'год', few: 'года', many: 'лет' })} назад`),
  memoryHalfYearAgo: 'Полгода назад в этот день',
  memoryMonthAgo: 'Месяц назад в этот день',
  memoryWeekAgo: 'Неделю назад',
  memoryCount: (n: number) => `${n} ${plural('ru', n, { one: 'запись', few: 'записи', many: 'записей' })}`,
  memoryOpen: 'Посмотреть',
  months: ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'],
  weekdays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
  dayTitle: (day: number, month: number, year: number) =>
    `${day} ${['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'][month]} ${year}`,
};

export type TogetherMessages = typeof ru;

const be: TogetherMessages = {
  memories: 'Успаміны',
  memoriesEmptyDay: 'У гэты дзень вы нічога не дасылалі.',
  memoriesPickDay: 'Дні з запісамі пазначаны. Націсніце на дзень, каб убачыць, што вы дасылалі.',
  memoryYearsAgo: (n) => (n === 1 ? 'У гэты дзень год таму' : `У гэты дзень ${n} ${plural('be', n, { one: 'год', few: 'гады', many: 'гадоў' })} таму`),
  memoryHalfYearAgo: 'Паўгода таму ў гэты дзень',
  memoryMonthAgo: 'Месяц таму ў гэты дзень',
  memoryWeekAgo: 'Тыдзень таму',
  memoryCount: (n) => `${n} ${plural('be', n, { one: 'запіс', few: 'запісы', many: 'запісаў' })}`,
  memoryOpen: 'Паглядзець',
  months: ['Студзень', 'Люты', 'Сакавік', 'Красавік', 'Май', 'Чэрвень', 'Ліпень', 'Жнівень', 'Верасень', 'Кастрычнік', 'Лістапад', 'Снежань'],
  weekdays: ['Пн', 'Аў', 'Ср', 'Чц', 'Пт', 'Сб', 'Нд'],
  dayTitle: (day, month, year) =>
    `${day} ${['студзеня', 'лютага', 'сакавіка', 'красавіка', 'мая', 'чэрвеня', 'ліпеня', 'жніўня', 'верасня', 'кастрычніка', 'лістапада', 'снежня'][month]} ${year}`,
};

const en: TogetherMessages = {
  memories: 'Memories',
  memoriesEmptyDay: 'You sent nothing on this day.',
  memoriesPickDay: 'Days with posts are marked. Tap a day to see what you sent.',
  memoryYearsAgo: (n) => (n === 1 ? 'On this day a year ago' : `On this day ${n} years ago`),
  memoryHalfYearAgo: 'Half a year ago on this day',
  memoryMonthAgo: 'A month ago on this day',
  memoryWeekAgo: 'A week ago',
  memoryCount: (n) => `${n} ${plural('en', n, { one: 'post', many: 'posts' })}`,
  memoryOpen: 'Take a look',
  months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  weekdays: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
  dayTitle: (day, month, year) =>
    `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][month]} ${day}, ${year}`,
};

export const togetherMessages = { ru, be, en };
