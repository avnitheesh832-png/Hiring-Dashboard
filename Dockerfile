FROM python:3.12-slim

WORKDIR /app

# System tz database (so Asia/Dubai resolves on the slim image)
RUN apt-get update && apt-get install -y --no-install-recommends tzdata \
    && rm -rf /var/lib/apt/lists/*

# Install deps first (better layer caching)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# App code
COPY . .

# Railway injects $PORT; fall back to 8080 if it isn't set so bind never fails.
CMD gunicorn app:app --workers 1 --threads 8 --timeout 120 --bind 0.0.0.0:${PORT:-8080}
