# Запуск и настройка

Команды выполняются в Windows CMD из папки с `package.json`. Для установки зависимостей используйте Node.js 22 и `npm ci`.

## Настройки

Создайте локальный `.env` из `.env.example`. `.env.production` создаётся из одноимённого шаблона или командой `npm run tunnel`. Секреты хранятся в `.env`.

| Переменная | Назначение |
| --- | --- |
| `PORT` | Порт Express, по умолчанию 3001. При изменении согласуйте порт с настройками Vite и туннеля |
| `SITE_URL` | Базовый адрес ссылок из писем. Для публичного проекта укажите адрес веб-сайта |
| `COOKIE_SECURE` | `1` для HTTPS и APK, `0` для локального HTTP |
| `CORS_ORIGINS` | Разрешённые адреса клиентов через запятую. Для APK нужен `https://localhost` |
| `VITE_API_BASE` | Публичный HTTPS-адрес API для APK, без суффикса `/api`. Указывается в `.env.production` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Отправка писем подтверждения и восстановления. Без SMTP ссылки выводятся в терминал сервера |
| `TELEGRAM_BOT_TOKEN` | Токен бота от [@BotFather](https://t.me/BotFather) |
| `NGROK_DOMAIN`, `TUNNEL_PORT` | Необязательные переменные окна CMD для туннеля |

## GigaChat и локальная модель

Android и браузер обращаются к Express. Telegram-бот запускается отдельно и читает те же настройки модели. После смены модели перезапустите оба процесса. Пересборка APK для этого не нужна.

Для локальной Qwen в LM Studio пример выглядит так. Имя модели должно совпадать с идентификатором в локальном сервере.

```dotenv
LLM_API_URL=http://127.0.0.1:1234/v1/chat/completions
LLM_API_KEY=lm-studio
LLM_MODEL=qwen2.5-7b-instruct-1m
```

Для GigaChat добавьте следующие параметры в `.env` и заполните ключ.

```dotenv
QUALM_PROVIDER=gigachat
GIGACHAT_AUTH_KEY=
GIGACHAT_SCOPE=GIGACHAT_API_PERS
GIGACHAT_MODEL=GigaChat-2
```

Скачайте корневой сертификат PEM по [инструкции GigaChat](https://developers.sber.ru/docs/ru/gigachat/certificates), сохраните его в корне проекта как `gigachat-root-ca.crt`. В каждом окне CMD перед запуском Express или бота выполните:

```cmd
set "NODE_EXTRA_CA_CERTS=%CD%\gigachat-root-ca.crt"
```

GigaChat получает текст диалога без результатов тестов из профиля. При ошибке используется настроенная резервная модель. Без неё Квалм отвечает по встроенным правилам.

## Telegram

1. Создайте бота через `/newbot` у [@BotFather](https://t.me/BotFather).
2. Запишите токен в `TELEGRAM_BOT_TOKEN` в локальном `.env`.
3. Выполните `npm run telegram` и отправьте боту `/start`.

`/chat` открывает диалог, `/tests` показывает каталог, `/reset` сбрасывает контекст и незавершённый тест. Уже отправленные сообщения остаются в Telegram. Для одного токена запускайте один процесс бота. Сайт и туннель для его работы не требуются.

## Android и APK

Нужны Android Studio, JDK 17 и Android SDK Platform 34. В проекте Gradle Wrapper 8.2.1, минимальная версия Android соответствует API 22.

1. Для проверки через ngrok добавьте в `.env`:

   ```dotenv
   COOKIE_SECURE=1
   CORS_ORIGINS=https://localhost,capacitor://localhost
   ```

2. В первом окне CMD запустите `npm run server`. Для GigaChat сначала задайте `NODE_EXTRA_CA_CERTS`.
3. Установите и авторизуйте [ngrok](https://ngrok.com/download), затем выполните `npm run tunnel` во втором окне. Дождитесь записи адреса в `.env.production`. Если уже есть публичный сервер, задайте его адрес в `VITE_API_BASE`.
4. В третьем окне выполните:

   ```cmd
   npm run android:build
   npm run android:open
   ```

5. В Android Studio дождитесь синхронизации Gradle и выберите **Build → Generate App Bundles or APKs → Generate APKs**. После синхронизации можно собрать debug APK и через CMD:

   ```cmd
   cd android
   gradlew.bat assembleDebug
   ```

APK появится в `android\app\build\outputs\apk\debug\app-debug.apk`. Для чата, профиля и форума телефон должен видеть сервер. Если HTTPS-адрес API изменился, обновите `VITE_API_BASE` и пересоберите APK. Для подписанного релиза используйте Build → Generate Signed Bundle / APK и храните файл подписи отдельно от репозитория.

## Проверка после запуска

- Откройте `http://127.0.0.1:3001/api/chat/status` и проверьте имя настроенной модели. Живой ответ проверьте сообщением в чате.
- Войдите в аккаунт, пройдите тест и убедитесь, что результат появился в профиле.
- Создайте тему и ответьте на комментарий из другого аккаунта. Проверьте вложенность ветки.
- Выйдите из первого аккаунта и откройте второй. У второго должна быть своя история.
- В Telegram запустите `/start`, пройдите тест и отправьте сообщение Квалму.

Если APK получает HTML вместо данных, проверьте адрес API, туннель и версию запущенного сервера. Если GigaChat не проходит проверку TLS, проверьте путь в `NODE_EXTRA_CA_CERTS` перед запуском Node.js.
