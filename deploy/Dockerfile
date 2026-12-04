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

# Single worker: SQLite is the source of truth for projects/sessions.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080", "--workers", "1", "--app-dir", "/app/backend"]
