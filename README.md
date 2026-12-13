# awixel-magic

Веб-версия личной страницы Елагина Антона Алексеевича на Flask с закрытой
страницей `/magic`, которая открывается после входа через Яндекс ID.

## Что внутри

- `/` — страница о себе: фото, биография, учёба, интересы, проект, контакты;
- `/magic` — без входа показывает только кнопку «Войти через Яндекс ID»,
  после входа включается камера: по улыбке взлетает фейерверк, а под ним
  появляется персональная карточка с аватаром, именем, случайным титулом,
  номером и гербом из идентификатора пользователя;
- `/magic/card.svg` — скачивание карточки в SVG;
- `/auth/yandex`, `/auth/yandex/callback`, `/logout` — вход и выход.

Распознавание улыбки работает целиком в браузере: MediaPipe Face Landmarker
скачивается из `static/vendor/mediapipe/`, модель — из `static/models/`.
Видео не покидает устройство пользователя, не передаётся на сервер и не
записывается. Камеру можно выключить кнопкой, а если доступ запрещён —
есть кнопка «Показать фейерверк» и карточка с титулом.

Сайт получает от Яндекса только имя и аватар. Токен не сохраняется:
он используется один раз, чтобы прочитать профиль.

## Запуск

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
.venv/bin/python app.py
```

Открыть <http://localhost:5000>.

## Настройка Яндекс ID

1. Создать приложение на <https://oauth.yandex.ru/client/new>, тип
   «Веб-сервисы».
2. Redirect URI: `http://localhost:5000/auth/yandex/callback`
   (позже добавить боевой адрес).
3. Доступы: `login:info`, `login:avatar`, `login:email`.
4. Положить Client ID и Client secret в `.env`:

```
SECRET_KEY=<длинная случайная строка>
YANDEX_CLIENT_ID=<client id>
YANDEX_CLIENT_SECRET=<client secret>
```

`.env` не попадает в git: он в `.gitignore`.

## Структура

```
app.py               маршруты, OAuth, генерация карточки
templates/           base.html, index.html, magic.html, error.html
static/css/          оформление и темы
static/js/           темы, «Другой титул», камера и фейерверк
static/img/          фото, иконка
static/models/       модель Face Landmarker (MediaPipe)
static/vendor/       MediaPipe tasks-vision: JS-бандл и WASM
requirements.txt     зависимости
.env.example         шаблон переменных окружения
render.yaml          конфигурация сервиса Render
```

## Деплой на Render

1. Создать Web Service из этого репозитория или Blueprint по `render.yaml`.
2. Build Command: `pip install -r requirements.txt`.
3. Start Command: `gunicorn app:app`.
4. Instance Type: Free.
5. Переменные окружения: `SECRET_KEY`, `YANDEX_REDIRECT_URI`,
   `YANDEX_CLIENT_ID`, `YANDEX_CLIENT_SECRET`.

Адрес сервиса: `https://<имя>.onrender.com`. Redirect URI для Яндекса:
`https://<имя>.onrender.com/auth/yandex/callback`.

Бесплатный инстанс засыпает через 15 минут без запросов, первый заход после
паузы занимает до минуты.

