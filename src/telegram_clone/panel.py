"""Shared browser entry point for the local panel and the offline demo."""

from pathlib import Path

from flask import Flask, render_template

from avatars import avatars

ROOT = Path(__file__).resolve().parents[2]


def create_panel(*, demo=False):
    app = Flask(
        __name__,
        static_folder=str(ROOT / "assets"),
        template_folder=str(ROOT / "templates"),
    )

    app.register_blueprint(avatars)

    @app.get("/")
    def index():
        return render_template("index.html", demo=demo)

    @app.get("/robots.txt")
    def robots():
        return "User-agent: *\nDisallow: /\n", {"Content-Type": "text/plain"}

    return app
