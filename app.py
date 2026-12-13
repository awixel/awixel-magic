import base64
import hashlib
import math
import mimetypes
import os
import secrets
from datetime import date
from urllib.parse import urlencode

import requests
from dotenv import load_dotenv
from flask import (
    Flask,
    Response,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
from flask import abort
from flask_compress import Compress
from werkzeug.middleware.proxy_fix import ProxyFix

load_dotenv()

mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("application/octet-stream", ".task")

app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_proto=1, x_host=1)
app.secret_key = os.environ.get("SECRET_KEY") or secrets.token_hex(32)
Compress(app)

YANDEX_CLIENT_ID = os.environ.get("YANDEX_CLIENT_ID", "")
YANDEX_CLIENT_SECRET = os.environ.get("YANDEX_CLIENT_SECRET", "")
YANDEX_SCOPE = os.environ.get("YANDEX_SCOPE", "")
YANDEX_AUTH_URL = "https://oauth.yandex.ru/authorize"
YANDEX_TOKEN_URL = "https://oauth.yandex.ru/token"
YANDEX_USERINFO_URL = "https://login.yandex.ru/info"

TITLES = [
    "Хранитель памяти",
    "Повелитель указателей",
    "Укротитель рекурсии",
    "Страж полуночных сборок",
    "Магистр асинхронности",
    "Архивариус исключений",
    "Навигатор по стеку вызовов",
    "Заклинатель байтов",
    "Смотритель мостов",
    "Повелитель хеш-таблиц",
    "Хранитель пустоты",
    "Распорядитель времени выполнения",
]


def redirect_uri() -> str:
    return os.environ.get("YANDEX_REDIRECT_URI") or url_for(
        "yandex_callback", _external=True
    )


def digest(value: str) -> bytes:
    return hashlib.sha256(value.encode("utf-8")).digest()


def pick_title(user_id: str, seed: str) -> str:
    data = digest(f"{user_id}:{seed}")
    return TITLES[data[0] % len(TITLES)]


def card_number(user_id: str) -> str:
    data = digest(user_id)
    number = int.from_bytes(data[:2], "big") % 9000 + 1000
    letter = "МАГ"
    return f"{number}–{letter}"


def ru_date(iso: str) -> str:
    try:
        year, month, day = iso.split("-")
        return f"{day}.{month}.{year}"
    except ValueError:
        return iso


app.add_template_filter(ru_date)


def sigil_svg(seed: str, size: int = 160) -> str:
    data = digest(seed)
    n = 9
    cx = cy = size / 2
    radius = size * 0.4
    points = []
    for i in range(n):
        angle = 2 * math.pi * i / n - math.pi / 2
        r = radius * (0.55 + data[i] / 255 * 0.45)
        points.append((cx + r * math.cos(angle), cy + r * math.sin(angle)))
    step = data[n] % (n - 1) + 2
    lines = []
    for i in range(n):
        a = points[i]
        b = points[(i * step) % n]
        lines.append(
            f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}"/>'
        )
    dots = "".join(
        f'<circle cx="{x:.1f}" cy="{y:.1f}" r="2.2"/>' for x, y in points
    )
    joined = "".join(lines)
    return (
        f'<svg viewBox="0 0 {size} {size}" aria-hidden="true" class="sigil-svg">'
        f'<circle cx="{cx}" cy="{cy}" r="{radius}" fill="none" stroke="currentColor" stroke-width="1" opacity=".35"/>'
        f'<g fill="none" stroke="currentColor" stroke-width="1.6">{joined}</g>'
        f'<g fill="currentColor">{dots}</g>'
        f"</svg>"
    )


def fetch_avatar(url: str | None) -> str | None:
    if not url:
        return None
    try:
        response = requests.get(url, timeout=8)
        response.raise_for_status()
        mime = response.headers.get("Content-Type", "image/jpeg").split(";")[0]
        if not mime.startswith("image/"):
            return None
        encoded = base64.b64encode(response.content).decode("ascii")
        return f"data:{mime};base64,{encoded}"
    except requests.RequestException:
        return None


def build_card_svg(user: dict, title: str, issued: str, seed: str) -> str:
    avatar = fetch_avatar(user.get("avatar"))
    initials = "".join(part[0] for part in user["name"].split()[:2]).upper()
    if avatar:
        avatar_markup = (
            f'<defs><clipPath id="avatarClip"><circle cx="112" cy="150" r="62"/></clipPath></defs>'
            f'<image href="{avatar}" x="50" y="88" width="124" height="124" '
            f'preserveAspectRatio="xMidYMid slice" clip-path="url(#avatarClip)"/>'
        )
    else:
        avatar_markup = (
            f'<circle cx="112" cy="150" r="62" fill="#22344a"/>'
            f'<text x="112" y="168" text-anchor="middle" font-size="44" fill="#8ab4e8" '
            f'font-family="system-ui, sans-serif" font-weight="700">{initials}</text>'
        )
    sig = sigil_svg(f"{user['id']}:{seed}", 140)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0e1724"/>
      <stop offset="1" stop-color="#141f31"/>
    </linearGradient>
  </defs>
  <rect width="640" height="400" rx="24" fill="url(#bg)"/>
  <rect x="8" y="8" width="624" height="384" rx="18" fill="none" stroke="#2f6fb5" stroke-opacity=".55"/>
  {avatar_markup}
  <text x="204" y="86" fill="#8ab4e8" font-size="13" letter-spacing="3" font-family="ui-monospace, monospace">ЛИЧНАЯ КАРТОЧКА</text>
  <text x="204" y="136" fill="#eef4fb" font-size="36" font-weight="700" font-family="system-ui, sans-serif">{user['name']}</text>
  <text x="204" y="176" fill="#8ab4e8" font-size="20" font-family="system-ui, sans-serif">{title}</text>
  <line x1="204" y1="206" x2="600" y2="206" stroke="#2a3a4f"/>
  <text x="204" y="242" fill="#93a4b8" font-size="12" letter-spacing="2" font-family="ui-monospace, monospace">ВЫДАН</text>
  <text x="204" y="266" fill="#eef4fb" font-size="18" font-family="system-ui, sans-serif">{ru_date(issued)}</text>
  <text x="360" y="242" fill="#93a4b8" font-size="12" letter-spacing="2" font-family="ui-monospace, monospace">НОМЕР</text>
  <text x="360" y="266" fill="#eef4fb" font-size="18" font-family="ui-monospace, sans-serif">{card_number(user['id'])}</text>
  <text x="204" y="342" fill="#6f8099" font-size="13" font-family="ui-monospace, monospace">awixel.github.io · магия</text>
  <g transform="translate(500 250)" color="#2f6fb5">{sig}</g>
</svg>"""


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/magic")
def magic():
    user = session.get("user")
    seed = (request.args.get("seed") or "0")[:32]
    if not user:
        return render_template(
            "magic.html",
            user=None,
            configured=bool(YANDEX_CLIENT_ID),
        )
    title = pick_title(user["id"], seed)
    issued = session.get("issued") or date.today().isoformat()
    return render_template(
        "magic.html",
        user=user,
        title=title,
        issued=issued,
        seed=seed,
        sigil=sigil_svg(f"{user['id']}:{seed}"),
        number=card_number(user["id"]),
        configured=True,
    )


@app.get("/magic/card.svg")
def magic_card():
    user = session.get("user")
    if not user:
        abort(403)
    seed = (request.args.get("seed") or "0")[:32]
    title = pick_title(user["id"], seed)
    issued = session.get("issued") or date.today().isoformat()
    svg = build_card_svg(user, title, issued, seed)
    return Response(
        svg,
        mimetype="image/svg+xml",
        headers={"Content-Disposition": 'attachment; filename="magic-card.svg"'},
    )


@app.get("/auth/yandex")
def yandex_login():
    if not YANDEX_CLIENT_ID or not YANDEX_CLIENT_SECRET:
        return render_template(
            "error.html",
            title="Яндекс ID не настроен",
            message=(
                "В окружении нет YANDEX_CLIENT_ID и YANDEX_CLIENT_SECRET. "
                "Создайте приложение на oauth.yandex.ru и заполните .env."
            ),
        ), 503
    state = secrets.token_urlsafe(24)
    session["oauth_state"] = state
    session["oauth_next"] = request.args.get("next", "/magic")
    params = {
        "response_type": "code",
        "client_id": YANDEX_CLIENT_ID,
        "redirect_uri": redirect_uri(),
        "state": state,
    }
    if YANDEX_SCOPE:
        params["scope"] = YANDEX_SCOPE
    return redirect(f"{YANDEX_AUTH_URL}?{urlencode(params)}")


@app.get("/auth/yandex/callback")
def yandex_callback():
    error = request.args.get("error")
    if error:
        return render_template(
            "error.html",
            title="Вход отменён",
            message=f"Яндекс вернул ошибку: {error}",
        ), 400

    state = request.args.get("state", "")
    expected = session.pop("oauth_state", None)
    if not expected or not secrets.compare_digest(state, expected):
        return render_template(
            "error.html",
            title="Проверка не пройдена",
            message="Параметр state не совпал. Начните вход заново.",
        ), 400

    code = request.args.get("code")
    if not code:
        return render_template(
            "error.html",
            title="Нет кода авторизации",
            message="Яндекс не вернул code. Попробуйте войти ещё раз.",
        ), 400

    try:
        token_response = requests.post(
            YANDEX_TOKEN_URL,
            data={
                "grant_type": "authorization_code",
                "code": code,
                "client_id": YANDEX_CLIENT_ID,
                "client_secret": YANDEX_CLIENT_SECRET,
            },
            timeout=10,
        )
        token_data = token_response.json()
    except (requests.RequestException, ValueError):
        return render_template(
            "error.html",
            title="Яндекс недоступен",
            message="Не удалось обменять код на токен. Попробуйте позже.",
        ), 502

    access_token = token_data.get("access_token")
    if not access_token:
        return render_template(
            "error.html",
            title="Токен не получен",
            message=token_data.get("error_description")
            or token_data.get("error")
            or "Яндекс не вернул access_token.",
        ), 400

    try:
        info_response = requests.get(
            YANDEX_USERINFO_URL,
            params={"format": "json"},
            headers={"Authorization": f"OAuth {access_token}"},
            timeout=10,
        )
        info = info_response.json()
    except (requests.RequestException, ValueError):
        return render_template(
            "error.html",
            title="Профиль недоступен",
            message="Не удалось получить данные пользователя.",
        ), 502

    name = (
        info.get("display_name")
        or " ".join(filter(None, [info.get("first_name"), info.get("last_name")]))
        or info.get("login")
        or "Гость"
    )
    avatar_info = info.get("default_avatar") or {}
    avatar = None if info.get("is_avatar_empty") else avatar_info.get("default")

    session["user"] = {
        "id": str(info.get("id", "")),
        "name": name,
        "login": info.get("login"),
        "avatar": avatar,
    }
    session["issued"] = date.today().isoformat()

    target = session.pop("oauth_next", "/magic")
    if not target.startswith("/"):
        target = "/magic"
    return redirect(target)


@app.get("/logout")
def logout():
    session.clear()
    return redirect(url_for("index"))


if __name__ == "__main__":
    app.run(debug=True)
