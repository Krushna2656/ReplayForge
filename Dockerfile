FROM node:24.24.0-bookworm-slim
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.25.0 --activate
COPY . .
RUN pnpm install --frozen-lockfile
EXPOSE 4173
CMD ["pnpm","dev:web","--host","0.0.0.0"]
