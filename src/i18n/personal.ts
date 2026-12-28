// Texts of the personal touches: theme, couple colour and its little test,
// animals, moods.

import type { CoupleColor } from '../lib/palette.ts';
import type { Mood } from '../lib/personal.ts';

const ru = {
  appearance: 'Оформление',
  themeSystem: 'Как в телефоне',
  themeLight: 'Светлая',
  themeDark: 'Тёмная',
  coupleColor: 'Цвет вашей пары',
  coupleColorHint: 'Общий для вас двоих: поменяется и у партнёра.',
  quizOffer: 'Какой вы цвет?',
  quizOfferText: 'Четыре вопроса, и приложение предложит цвет вашей пары. Потом его можно поменять.',
  quizStart: 'Пройти тест',
  quizAgain: 'Пройти тест заново',
  quizLater: 'Не сейчас',
  quizStep: (n: number, of: number) => `Вопрос ${n} из ${of}`,
  quizResultTitle: 'Ваш цвет',
  quizTake: 'Взять этот цвет',
  quizPickOther: 'Или выберите свой:',
  quizQuestions: [
    { q: 'Идеальный вечер вдвоём', a: ['Плед, чай и кино', 'Прогулка у воды', 'Ужин при свечах', 'Палатка, костёр и звёзды'] },
    { q: 'Какие вы вместе?', a: ['Шумные и весёлые', 'Спокойные и надёжные', 'Нежные и романтичные', 'Загадочные, на своей волне'] },
    { q: 'Куда бы вы поехали?', a: ['К морю', 'В горы или в лес', 'В большой шумный город', 'Туда, где тихо и сказочно'] },
    { q: 'Как вы говорите «люблю»?', a: ['Объятиями и поцелуями', 'Заботой и делами', 'Сюрпризами и записками', 'Шутками и смехом'] },
  ],
  colorNames: {
    rose: 'Розовый', coral: 'Коралловый', amber: 'Янтарный', green: 'Зелёный',
    teal: 'Бирюзовый', blue: 'Синий', violet: 'Фиолетовый', plum: 'Сливовый',
  } satisfies Record<CoupleColor, string>,
  colorMeanings: {
    rose: 'Нежность и романтика', coral: 'Огонь и смех', amber: 'Тепло и уют', green: 'Забота и спокойствие',
    teal: 'Свежесть и доверие', blue: 'Глубина и верность', violet: 'Мечты и волшебство', plum: 'Страсть и загадка',
  } satisfies Record<CoupleColor, string>,

  react: 'Реакция',
  aboutMe: 'Обо мне',
  myAnimal: 'Какое вы животное?',
  myAnimalHint: 'Оно появится рядом с вашим именем у вас и у партнёра.',
  noAnimal: 'Без животного',
  myMood: 'Настроение',
  myMoodHint: 'Партнёр видит его сутки, потом оно пропадает само.',
  statusPlaceholder: 'Пара слов: «в дороге», «на паре»…',
  moodSave: 'Показать партнёру',
  moodClear: 'Убрать',
  moodSet: 'Какое у вас настроение?',
  moods: {
    happy: 'Хорошо', inlove: 'Люблю', miss: 'Скучаю', sleepy: 'Сплю', busy: 'Работаю', sad: 'Грущу',
    sick: 'Болею', angry: 'Злюсь', calm: 'Отдыхаю', party: 'Праздную', hungry: 'Хочу есть', study: 'Учусь',
  } satisfies Record<Mood, string>,
};

export type PersonalMessages = typeof ru;

const be: PersonalMessages = {
  appearance: 'Афармленне',
  themeSystem: 'Як у тэлефоне',
  themeLight: 'Светлая',
  themeDark: 'Цёмная',
  coupleColor: 'Колер вашай пары',
  coupleColorHint: 'Агульны для вас дваіх: зменіцца і ў партнёра.',
  quizOffer: 'Які вы колер?',
  quizOfferText: 'Чатыры пытанні, і праграма прапануе колер вашай пары. Потым яго можна змяніць.',
  quizStart: 'Прайсці тэст',
  quizAgain: 'Прайсці тэст нанова',
  quizLater: 'Не цяпер',
  quizStep: (n, of) => `Пытанне ${n} з ${of}`,
  quizResultTitle: 'Ваш колер',
  quizTake: 'Узяць гэты колер',
  quizPickOther: 'Або выберыце свой:',
  quizQuestions: [
    { q: 'Ідэальны вечар удваіх', a: ['Плед, гарбата і кіно', 'Прагулка каля вады', 'Вячэра пры свечках', 'Палатка, вогнішча і зоркі'] },
    { q: 'Якія вы разам?', a: ['Шумныя і вясёлыя', 'Спакойныя і надзейныя', 'Пяшчотныя і рамантычныя', 'Загадкавыя, на сваёй хвалі'] },
    { q: 'Куды б вы паехалі?', a: ['Да мора', 'У горы або ў лес', 'У вялікі шумны горад', 'Туды, дзе ціха і казачна'] },
    { q: 'Як вы кажаце «кахаю»?', a: ['Абдымкамі і пацалункамі', 'Клопатам і справамі', 'Сюрпрызамі і запіскамі', 'Жартамі і смехам'] },
  ],
  colorNames: {
    rose: 'Ружовы', coral: 'Каралавы', amber: 'Бурштынавы', green: 'Зялёны',
    teal: 'Бірузовы', blue: 'Сіні', violet: 'Фіялетавы', plum: 'Слівовы',
  },
  colorMeanings: {
    rose: 'Пяшчота і рамантыка', coral: 'Агонь і смех', amber: 'Цяпло і ўтульнасць', green: 'Клопат і спакой',
    teal: 'Свежасць і давер', blue: 'Глыбіня і вернасць', violet: 'Мары і чараўніцтва', plum: 'Страсць і загадка',
  },

  react: 'Рэакцыя',
  aboutMe: 'Пра мяне',
  myAnimal: 'Якая вы жывёла?',
  myAnimalHint: 'Яна з’явіцца побач з вашым імем у вас і ў партнёра.',
  noAnimal: 'Без жывёлы',
  myMood: 'Настрой',
  myMoodHint: 'Партнёр бачыць яго суткі, потым ён знікае сам.',
  statusPlaceholder: 'Пара слоў: «у дарозе», «на пары»…',
  moodSave: 'Паказаць партнёру',
  moodClear: 'Прыбраць',
  moodSet: 'Які ў вас настрой?',
  moods: {
    happy: 'Добра', inlove: 'Кахаю', miss: 'Сумую', sleepy: 'Сплю', busy: 'Працую', sad: 'Журуся',
    sick: 'Хварэю', angry: 'Злуюся', calm: 'Адпачываю', party: 'Святкую', hungry: 'Хачу есці', study: 'Вучуся',
  },
};

const en: PersonalMessages = {
  appearance: 'Appearance',
  themeSystem: 'Same as phone',
  themeLight: 'Light',
  themeDark: 'Dark',
  coupleColor: 'Your couple colour',
  coupleColorHint: 'Shared by the two of you: it changes for your partner too.',
  quizOffer: 'Which colour are you two?',
  quizOfferText: 'Four questions, and the app suggests a colour for your couple. You can change it later.',
  quizStart: 'Take the test',
  quizAgain: 'Take the test again',
  quizLater: 'Not now',
  quizStep: (n, of) => `Question ${n} of ${of}`,
  quizResultTitle: 'Your colour',
  quizTake: 'Take this colour',
  quizPickOther: 'Or pick your own:',
  quizQuestions: [
    { q: 'A perfect evening together', a: ['A blanket, tea and a film', 'A walk by the water', 'Dinner by candlelight', 'A tent, a fire and the stars'] },
    { q: 'What are you like together?', a: ['Loud and cheerful', 'Calm and dependable', 'Tender and romantic', 'Mysterious, in a world of our own'] },
    { q: 'Where would you go?', a: ['To the sea', 'To the mountains or a forest', 'To a big noisy city', 'Somewhere quiet and magical'] },
    { q: 'How do you say “I love you”?', a: ['With hugs and kisses', 'With care and deeds', 'With surprises and notes', 'With jokes and laughter'] },
  ],
  colorNames: {
    rose: 'Rose', coral: 'Coral', amber: 'Amber', green: 'Green',
    teal: 'Teal', blue: 'Blue', violet: 'Violet', plum: 'Plum',
  },
  colorMeanings: {
    rose: 'Tenderness and romance', coral: 'Fire and laughter', amber: 'Warmth and comfort', green: 'Care and calm',
    teal: 'Freshness and trust', blue: 'Depth and loyalty', violet: 'Dreams and magic', plum: 'Passion and mystery',
  },

  react: 'React',
  aboutMe: 'About me',
  myAnimal: 'Which animal are you?',
  myAnimalHint: 'It appears next to your name, for you and for your partner.',
  noAnimal: 'No animal',
  myMood: 'Mood',
  myMoodHint: 'Your partner sees it for a day, then it goes away by itself.',
  statusPlaceholder: 'A few words: “on my way”, “in class”…',
  moodSave: 'Show my partner',
  moodClear: 'Remove',
  moodSet: 'How are you feeling?',
  moods: {
    happy: 'Feeling good', inlove: 'In love', miss: 'Missing you', sleepy: 'Sleeping', busy: 'Working', sad: 'Feeling sad',
    sick: 'Unwell', angry: 'Annoyed', calm: 'Resting', party: 'Celebrating', hungry: 'Hungry', study: 'Studying',
  },
};

export const personalMessages = { ru, be, en };
