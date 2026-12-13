# awixel-magic

Веб-версия личной страницы Елагина Антона Алексеевича на Flask с закрытой
страницей `/magic`, которая открывается после входа через Яндекс ID.

## Что внутри

- `/` — страница о себе: фото, биография, учёба, интересы, проект, контакты;
- `/magic` — без входа показывает только кнопку «Войти через Яндекс ID»,
  после входа открывается карта звёздного неба северного полушария на весь
  экран в духе планетария: небо прокручивается перетаскиванием мыши,
  масштаб меняется колесом, при наведении на созвездие появляются линии
  и название;
- `/auth/yandex`, `/auth/yandex/callback`, `/logout` — вход и выход.

## Карта звёздного неба

Данные лежат в `static/data/sky.json`: 10 486 звёзд до 7-й звёздной величины
(склонение от −25°), 47 созвездий северного полушария со списками звёзд,
которые соединяются линиями. Звёзды, входящие в созвездия, рисуются крупнее
и ярче фоновых. Взгляд находится внутри небесной сферы: карта строится
перспективной проекцией, как в планетарии, плюс faint-сетка экваториальных
координат для ориентации.

Источник каталога и линий — [d3-celestial](https://github.com/ofrohn/d3-celestial)
(Olaf Frohn, лицензия BSD-3-Clause, текст в
`static/data/LICENSE-d3-celestial.txt`). Русские названия созвездий взяты
из того же каталога.

Управление: перетаскивание мышью — небо прокручивается по горизонтали
с инерцией, колесо мыши или кнопки `+`/`−` — угол обзора (35°–140°),
двойной щелчок или `⌂` — сброс вида. Наведение на созвездие увеличивает его
звёзды, соединяет их линиями и показывает название.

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
app.py               маршруты и OAuth
templates/           base.html, index.html, magic.html, error.html
static/css/          оформление и темы
static/js/           переключение тем, карта звёздного неба
static/img/          фото, иконка
static/data/         каталог звёзд и созвездий, лицензия d3-celestial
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

