# Written by blitz.cloud for this project. It is yours now: blitz.cloud
# builds from it as it is, and you can change it like any other file.
FROM node:22-alpine AS frontend-build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim AS base
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

FROM base AS final
RUN apt-get update && apt-get install -y --no-install-recommends nginx \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY backend/app ./app
COPY --from=frontend-build /app/frontend/dist ./frontend_dist
COPY media ./media

RUN mkdir -p /tmp/nginx_client /tmp/nginx_proxy /tmp/nginx_fastcgi /tmp/nginx_uwsgi /tmp/nginx_scgi \
    /app/media/videos /app/media/audio /app/media/grupos /app/media/perfis \
    && chown -R 1000:1000 /app /tmp/nginx_client /tmp/nginx_proxy /tmp/nginx_fastcgi /tmp/nginx_uwsgi /tmp/nginx_scgi \
    && chown -R 1000:1000 /var/log/nginx /var/lib/nginx 2>/dev/null || true

RUN cat <<'EOF' > /etc/nginx/nginx.conf
pid /tmp/nginx.pid;
error_log /dev/stderr;
events { worker_connections 1024; }
http {
    include /etc/nginx/mime.types;
    default_type application/octet-stream;
    client_max_body_size 120M;
    access_log off;
    client_body_temp_path /tmp/nginx_client;
    proxy_temp_path /tmp/nginx_proxy;
    fastcgi_temp_path /tmp/nginx_fastcgi;
    uwsgi_temp_path /tmp/nginx_uwsgi;
    scgi_temp_path /tmp/nginx_scgi;

    server {
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
    proxy_connect_timeout 60s;
        listen 8080;

        location = /health {
            proxy_pass http://127.0.0.1:8000/health;
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
        }

        location /api/ {
            proxy_pass http://127.0.0.1:8000;
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
        }

        location /media/ {
            proxy_pass http://127.0.0.1:8000/media/;
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
        }

        location / {
            root /app/frontend_dist;
            try_files $uri $uri/ /index.html;
        }
    }
}
EOF

RUN chmod -R 777 /var/lib/nginx /var/log/nginx 2>/dev/null || true

ENV PORT=8080
ENV SMARTBOOK_MEDIA_DIR=/app/media
EXPOSE 8080


# Armazenamento de fotografias, v?deos, ?udios e anexos
RUN mkdir -p /app/media/videos /app/media/audio /app/media/grupos /app/media/perfis /app/media/stories /app/media/publicacoes /app/media/mensagens_privadas \
    && chown -R 1000:1000 /app/media

USER 1000:1000

CMD ["sh", "-c", "nginx -g 'daemon off;' & exec uvicorn app.main:app --host 0.0.0.0 --port 8000"]
