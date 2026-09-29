# Tysiąc siadany
**Zmodyfikowana wersja znanej gry w Tysiąca**

## Stack
* React + Tailwind for the client
* .NET for the server
* SignalR for realtime

## Deploy (Docker) — one config file

```bash
cp .env.example .env
# edit .env (Discord, ports, admin token)
make prod
```

- Frontend: http://localhost:5173
- API (via nginx): http://localhost:5173/api/

That root `.env` is the **only** file you need to configure. Secrets must not go into compose YAML.

```bash
make dev    # same stack, foreground logs
make down   # stop
make logs   # follow logs
```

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
GAME_LOG_DIR=/data/game-logs
GAME_LOG_HOST_DIR=./game-logs
```

Backend appends JSONL events (`decision`, `trick_end`, `round_end`, `game_end`, …) with full oracle state (all hands, table, bids, legal actions). Host path is `./game-logs` by default — useful later for imitation learning / RL.

## Discord Activity
Set in root `.env`:
* `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` / `DISCORD_REDIRECT_URI`
* optional: `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`
* `ADMIN_TOKEN` for the hidden admin panel

Frontend Vite vars are derived from the same `.env` at image build time (`VITE_DISCORD_*` ← Discord fields).

### Discord developer portal
* Embedded app URL: `https://your.domain.com`
* OAuth2 redirect URL must match `DISCORD_REDIRECT_URI`
* Allow the frontend origin in CORS

### API
* `POST /api/token` — Discord OAuth2 code → access token

## Non-Docker frontend
Use `GameClient/.env.development` with `npm run dev`. Backend still needs the Discord env vars.

## Default Assets
[Sounds](https://pixabay.com) · [Cards](https://www.me.uk/cards/)
