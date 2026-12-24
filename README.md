# Рядом

Бесплатное приложение для пар: записки, рисунки и фото для любимого человека. Рабочее название.

- `src/` — мобильное приложение (Expo, React Native, TypeScript).
- `supabase/` — база данных и серверные функции бота.
- `telegram/miniapp/` — холст для рисования в Telegram.
- `DEVLOG.md` — журнал разработки: что сделано, почему и чем проверено.
- `docs/telegram-setup.md` — настройка сервера и бота.

## Запуск

```bash
npm install
npm run web          # приложение в браузере; без настроек сервера работает демо-режим
npm test             # все тесты
npm run typecheck
npm --prefix telegram/miniapp install
npm --prefix telegram/miniapp run dev   # холст в браузере
```
