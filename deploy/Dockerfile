FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    APP_DATA_DIR=/app/data \
    APP_DB_PATH=/app/data/app.db \
    APP_PROTOTYPE=/app/prototype/index_v5.html

WORKDIR /app

COPY backend /app/backend
COPY prototype /app/prototype
COPY data /app/data

RUN pip install --no-cache-dir /app/backend

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import json, urllib.request; data=json.load(urllib.request.urlopen('http://127.0.0.1:8080/api/health', timeout=3)); assert data.get('ok') is True and data.get('db') == 'ok'"

# Single worker: SQLite is the source of truth for projects/sessions.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080", "--workers", "1", "--app-dir", "/app/backend"]
