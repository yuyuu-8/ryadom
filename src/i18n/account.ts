// Texts about the account: recovery code, Telegram link.

const ru = {
  recovery: 'Код восстановления',
  recoveryHint: 'С этим кодом вы войдёте в свой аккаунт на новом телефоне или после переустановки. Без него пара и вся история останутся только на этом телефоне.',
  recoveryHas: 'Код уже создан. Показать его снова нельзя, можно только создать новый.',
  recoveryCreate: 'Создать код',
  recoveryReplace: 'Создать новый код',
  recoveryReplaceWarning: 'Старый код перестанет работать, а другие телефоны с этим аккаунтом выйдут из него.',
  recoveryYourCode: 'Ваш код',
  recoveryKeep: 'Запишите его или отправьте себе в «Избранное». Мы показываем его один раз. Никому не говорите: с кодом можно войти в ваш аккаунт.',
  recoveryShare: 'Сохранить или отправить себе',
  recoveryShareText: (code: string) => `Мой код восстановления в приложении «Рядом»: ${code}`,
  restoreLink: 'У меня уже есть аккаунт',
  restoreTitle: 'Вход по коду',
  restoreText: 'Введите код восстановления, который вы сохранили на прежнем телефоне.',
  restorePlaceholder: 'XXXXX-XXXXX-XXXXX-XXXXX',
  restoreEnter: 'Войти',
};

export type AccountMessages = typeof ru;

const be: AccountMessages = {
  recovery: 'Код аднаўлення',
  recoveryHint: 'З гэтым кодам вы ўвойдзеце ў свой акаўнт на новым тэлефоне або пасля пераўсталёўкі. Без яго пара і ўся гісторыя застануцца толькі на гэтым тэлефоне.',
  recoveryHas: 'Код ужо створаны. Паказаць яго зноў нельга, можна толькі стварыць новы.',
  recoveryCreate: 'Стварыць код',
  recoveryReplace: 'Стварыць новы код',
  recoveryReplaceWarning: 'Стары код перастане працаваць, а іншыя тэлефоны з гэтым акаўнтам выйдуць з яго.',
  recoveryYourCode: 'Ваш код',
  recoveryKeep: 'Запішыце яго або дашліце сабе ў «Абранае». Мы паказваем яго адзін раз. Нікому не кажыце: з кодам можна ўвайсці ў ваш акаўнт.',
  recoveryShare: 'Захаваць або даслаць сабе',
  recoveryShareText: (code) => `Мой код аднаўлення ў праграме «Побач»: ${code}`,
  restoreLink: 'У мяне ўжо ёсць акаўнт',
  restoreTitle: 'Уваход па кодзе',
  restoreText: 'Увядзіце код аднаўлення, які вы захавалі на ранейшым тэлефоне.',
  restorePlaceholder: 'XXXXX-XXXXX-XXXXX-XXXXX',
  restoreEnter: 'Увайсці',
};

const en: AccountMessages = {
  recovery: 'Recovery code',
  recoveryHint: 'With this code you get into your account on a new phone or after reinstalling. Without it your couple and all history stay on this phone only.',
  recoveryHas: 'A code already exists. It cannot be shown again; you can only make a new one.',
  recoveryCreate: 'Create a code',
  recoveryReplace: 'Create a new code',
  recoveryReplaceWarning: 'The old code stops working, and other phones using this account are signed out.',
  recoveryYourCode: 'Your code',
  recoveryKeep: 'Write it down or send it to your own saved messages. We show it once. Tell nobody: the code lets anyone into your account.',
  recoveryShare: 'Save or send to myself',
  recoveryShareText: (code) => `My recovery code for the Ryadom app: ${code}`,
  restoreLink: 'I already have an account',
  restoreTitle: 'Enter with a code',
  restoreText: 'Type the recovery code you saved on your previous phone.',
  restorePlaceholder: 'XXXXX-XXXXX-XXXXX-XXXXX',
  restoreEnter: 'Enter',
};

export const accountMessages = { ru, be, en };
