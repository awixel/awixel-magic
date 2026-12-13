import mimetypes
import os
import secrets
from urllib.parse import urlencode

import requests
from dotenv import load_dotenv
from flask import (
    Flask,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
from flask_compress import Compress
from werkzeug.middleware.proxy_fix import ProxyFix

load_dotenv()

mimetypes.add_type("text/javascript", ".mjs")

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


def redirect_uri() -> str:
    return os.environ.get("YANDEX_REDIRECT_URI") or url_for(
        "yandex_callback", _external=True
    )


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/magic")
def magic():
    user = session.get("user")
    return render_template(
        "magic.html",
        user=user,
        configured=bool(YANDEX_CLIENT_ID),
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
