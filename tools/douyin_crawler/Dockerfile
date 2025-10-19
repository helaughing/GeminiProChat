FROM python:3.11-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# System deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    wget gnupg ca-certificates curl fonts-noto fonts-noto-cjk \
    libnss3 libatk1.0-0 libatk-bridge2.0-0 libdrm2 libxkbcommon0 \
    libx11-xcb1 libxcb1 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 \
    libasound2 libxshmfence1 libgbm1 libpango-1.0-0 libcairo2 libatspi2.0-0 \
    xvfb \
 && rm -rf /var/lib/apt/lists/*

COPY tools/douyin_crawler/requirements.txt /app/tools/douyin_crawler/requirements.txt
RUN pip install --no-cache-dir -r /app/tools/douyin_crawler/requirements.txt \
    && python -m playwright install --with-deps chromium

COPY . /app

WORKDIR /app/tools/douyin_crawler

CMD ["python", "-m", "douyin_crawler.cli", "run"]
