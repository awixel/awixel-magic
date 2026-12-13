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
(склонение от −25°), 36 созвездий северного полушария (центр фигуры выше
небесного экватора) со списками звёзд, которые соединяются линиями. Звёзды,
входящие в созвездия, рисуются крупнее и ярче, а фоновые звёзды приглушены,
чтобы фигуры созвездий читались. Взгляд находится внутри небесной сферы:
карта строится перспективной проекцией, как в планетарии, плюс faint-сетка
экваториальных координат для ориентации.

Каталог звёзд — [d3-celestial](https://github.com/ofrohn/d3-celestial)
(Olaf Frohn, BSD-3-Clause, текст в `static/data/LICENSE-d3-celestial.txt`).
Фигуры созвездий — небесная культура
[Stellarium «Western (Sky & Telescope)»](https://github.com/Stellarium/stellarium-skycultures/tree/master/western_SnT),
линии заданы номерами HIP и взяты из одного источника для всех созвездий
(Sky & Telescope, CC BY-SA 2.0 — `static/data/LICENSE-skycultures.txt`).
Русские названия созвездий взяты из каталога d3-celestial.

Управление: перетаскивание мышью — небо прокручивается по горизонтали
с инерцией и наклоняется по вертикали в пределах ±80° (дальше камера
упирается в предел и не залипает), колесо мыши или кнопки `+`/`−` —
угол обзора (35°–140°), двойной щелчок или `⌂` — сброс вида. Наведение
на созвездие увеличивает его звёзды, соединяет их линиями и показывает
название.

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
static/data/         каталог звёзд и созвездий, тексты лицензий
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

