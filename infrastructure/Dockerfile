FROM node:24-bookworm-slim AS frontend
WORKDIR /build
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/office-scene/package.json packages/office-scene/package.json
RUN pnpm install --frozen-lockfile
COPY apps/web apps/web
COPY packages packages
ENV VITE_TEAM_MODE=true
ENV VITE_API_URL=/api/v1
RUN pnpm --filter @daftar/web build

FROM node:24-bookworm-slim AS codex
RUN npm install --global @openai/codex@0.155.0

FROM python:3.13-slim-bookworm
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
ENV PATH="/app/.venv/bin:/usr/local/bin:$PATH"
ENV DAFTAR_WEB_DIST=/app/web
COPY --from=codex /usr/local/bin/node /usr/local/bin/node
COPY --from=codex /usr/local/lib/node_modules/@openai /usr/local/lib/node_modules/@openai
RUN ln -s /usr/local/lib/node_modules/@openai/codex/bin/codex.js /usr/local/bin/codex
RUN pip install --no-cache-dir uv==0.13.1
COPY pyproject.toml uv.lock README.md ./
COPY services/api/src services/api/src
COPY services/worker/src services/worker/src
COPY services/api/alembic.ini services/api/alembic.ini
COPY services/api/alembic services/api/alembic
RUN uv sync --frozen --no-dev --no-editable
COPY --from=frontend /build/apps/web/dist /app/web
RUN useradd --uid 10001 --create-home daftar && chown -R daftar:daftar /app
USER daftar
EXPOSE 8000
CMD ["python", "-m", "daftar_worker.hosted", "--migrate"]
