FROM oven/bun:1.1.29 AS builder
WORKDIR /app
COPY package.json bun.lockb* tsconfig.json bunfig.toml ./
COPY src ./src
RUN bun install --frozen-lockfile
RUN bun build src/index.ts --compile --target=bun-linux-x64 --outfile /app/whatsapp-bot

FROM gcr.io/distroless/cc-debian12:nonroot
WORKDIR /app
ENV NODE_ENV=production
ENV AUTH_DIR=/data/auth
VOLUME ["/data"]
COPY --from=builder /app/whatsapp-bot /app/whatsapp-bot
ENTRYPOINT ["/app/whatsapp-bot"]
