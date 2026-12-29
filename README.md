# Tysiąc siadany
**Zmodyfikowana wersja znanej gry w Tysiąca**

## Stack
* SolidJS + Tailwind for the client
* Rust (axum + tokio) for the server
* Plain WebSocket with JSON messages for realtime
* PostgreSQL for accounts and match history

## Deploy

All you need is Docker and one `.env` file:

```bash
cp .env.example .env    # fill in what you use; empty works too
docker compose up -d
```

The game is at http://localhost:5173.

**Domain with HTTPS:** set `DOMAIN` in `.env` and uncomment `COMPOSE_PROFILES=https`. The certificate is fetched and renewed for you. The domain must point to the server, and ports 80 and 443 must be free. If you already run a proxy, point it at port 5173 instead.

**After a change in `.env`:**

```bash
docker compose up -d
```

**Update:**

```bash
git pull && docker compose up -d
```

**Database backup:**

```bash
docker compose exec -T db pg_dump -U tysiac tysiac > backup.sql
```

Data lives in `pgdata`, `game-state`, `data-protection` and `game-logs` next to `docker-compose.yml`. All settings are described in [AGENTS.md](AGENTS.md#environment-variables).

## Custom decks
Put a folder with 24 SVGs in `GameClient/customs/` (see `custom1`).  
With Docker, the skin list refreshes on container start — no manual script.

To require an unlock code before the skin appears in settings, add it to root `.env`:

```bash
SKIN_CODES=anime:KOT123,custom1:PIES456
```

Format: `skinId:code` pairs separated by commas (same `skinId` as the folder name).  
Codes are shared (not per-user); the browser stores entered codes in `localStorage` and the backend validates them. Skins not listed in `SKIN_CODES` stay public.

## Game trajectory logs (ML)
Set in root `.env`:

```bash
GAME_LOG_ENABLED=true
```

Backend appends JSONL events (`decision`, `trick_end`, `round_end`, `game_end`, …) with full oracle state (all hands, table, bids, legal actions). Host path is `./game-logs` by default — useful later for imitation learning / RL.

## Discord Activity
Set in root `.env`:
* `DOMAIN`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`
* optional: `DISCORD_BOT_TOKEN`

### Discord developer portal
* Embedded app URL: `https://your.domain.com`
* OAuth2 redirect URL: `https://your.domain.com/` (or your `DISCORD_REDIRECT_URI`)

### API
* `POST /api/token` — Discord OAuth2 code → access token

## Without Docker
```bash
docker compose up -d db              # or any PostgreSQL
cd GameServer && cargo run           # http://localhost:5224
```

```bash
cd GameClient && npm install && npm run dev   # http://localhost:5173
```

The client reads `GameClient/.env.development`. The server reads environment variables; without any it uses the local `tysiac` database and the admin token `dev-admin-token` (debug builds only).

`make test` runs the server tests and type-checks the client.

## Default Assets
[Sounds](https://pixabay.com) · [Cards](https://www.me.uk/cards/)
