FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev

# Existing volumes include earlier Python files. Only read data from that path.
ENV WEB_HOST=0.0.0.0 TELEGRAM_CLONE_DATA_DIR=/app/src/telegram_clone
RUN mkdir -p /app/src/telegram_clone
COPY src/ ./program/
COPY templates/ ./templates/
COPY assets/ ./assets/
ENTRYPOINT ["/app/.venv/bin/python", "program/telegram_clone/main.py"]
