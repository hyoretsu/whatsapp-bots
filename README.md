# WhatsApp Group to Channel Forwarder

A WhatsApp bot built with Bun, TypeScript, and Baileys that forwards all messages from a group to a channel.

## Requirements
- Bun
- A WhatsApp account to scan the QR code

## Setup
1. Install dependencies:
   - `bun install`
2. Set environment variables:
   - `GROUPS`: Comma-separated group subjects to forward (e.g. `Group A,Group B`)
   - `CHANNEL`: Target channel subject (community announcement group name)
   - `DATABASE_URL`: Postgres connection string used to store auth state
   - `AUTH_TABLE`: (optional) Auth table name (default: `public.baileys_auth`)
   - `LOG_LEVEL`: (optional) Logging level (default: `info`)

## Run (development)
- `bun run src/index.ts`

## Build binary
- `bun run build`

## Run binary
- `./dist/whatsapp-bot`

## Docker (distroless)
1. Build image:
   - `docker build -t whatsapp-bot .`
2. Run container:
   - `docker run --rm -e GROUP_ID=... -e CHANNEL_ID=... -v $(pwd)/data:/data whatsapp-bot`

> The first run prints a QR code in the logs. Scan it to authenticate.
