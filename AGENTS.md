# AI Agent Operations Guide

This guide is optimized for AI agents working on this repository. It explains how to run the project, where to look first, and how to reason about the realtime game flow.

## Where to Look First

The server is Rust (axum, tokio, sqlx), the client is SolidJS (Vite, Tailwind). Read in this order:
1. `GameServer/src/main.rs` (startup) and `GameServer/src/config.rs` (environment variables)
2. `GameServer/src/hub.rs` (realtime API, connections, tables, bot turns)
3. `GameServer/src/game.rs` (game rules and phases), `lobby.rs` (rooms before the start), `contexts.rs` (JSON sent to clients)
4. `GameServer/src/http.rs`, `auth/`, `db.rs` (REST API, sign-in, accounts)
5. `GameClient/src/services/Connection.ts` and `GameService.ts` (WebSocket client)
6. `GameClient/src/App.tsx` (routes) and `pages/Table.tsx` (the game screen)
7. `GameClient/src/services/DiscordActivityService.ts` (Discord embedded auth)

`docs/ARCHITECTURE.md` describes the wire protocol and how state is shared between tasks.

## Quick Run

Single config file: copy `.env.example` → `.env`, then:

```
make prod   # detached
make dev    # foreground
```

- Frontend (Nginx): http://localhost:5173
- Backend (Nginx proxied): http://localhost:5173/api/
- Backend direct: http://localhost:5224

Without Docker: `cargo run` in `GameServer` (needs PostgreSQL) and `npm run dev` in `GameClient`.

## Environment Variables

All deploy settings live in the **repository root `.env`** (gitignored). Compose and frontend build args read from it.

Required for Discord OAuth:
- `DISCORD_CLIENT_ID`
- `DISCORD_CLIENT_SECRET`
- `DISCORD_REDIRECT_URI`

Optional Google OAuth:
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI`

Optional Discord bot (slash commands for channel lobbies):
- `DISCORD_BOT_TOKEN` — if empty, the bot does not start
- `DISCORD_GUILD_ID` — optional, speeds up slash command registration in dev

Also:
- `ADMIN_TOKEN`
- `BIND_ADDR` (default `0.0.0.0:5224`; `0.0.0.0:5000` in the container), `CORS_ORIGINS` (comma separated), `RUST_LOG`
- `VITE_BACKEND_URL` (default `/api` for Docker/nginx)
- `BACKEND_PORT` / `FRONTEND_PORT`
- `SKIN_CODES` — optional `skinId:code,skinId:code`; listed custom decks stay hidden in settings until the shared code is entered (validated by backend, codes stored in browser localStorage)
- `GAME_LOG_ENABLED` / `GAME_LOG_DIR` / `GAME_LOG_HOST_DIR` — optional JSONL trajectory dumps (oracle state + decisions) for future ML training; volume mounted on backend
- `AI_MODEL_ENABLED` / `AI_MODEL_PATH_SIADANY` / `AI_MODEL_PATH_STANDARD` / `AI_MODEL_PATH` / `AI_MODEL_HOST_DIR` / `AI_MODEL_PHASES` — optional neural bots per game mode (`ml/README.md`); falls back to the heuristic bot

Frontend `VITE_DISCORD_CLIENT_ID` / `VITE_DISCORD_REDIRECT_URI` are filled from the Discord fields at image build time. If client id is empty, Discord Activity features are disabled in the browser.

Custom decks: folders under `GameClient/customs/`; `skins.json` is regenerated on frontend container start.

## Realtime API Contract (WebSocket at `/gameHub`)

### Client -> Server
- Lobby: `CreateRoom`, `JoinRoom`, `JoinTeam`, `LeaveTeam`, `AddBots`, `KickPlayer`, `UpdateRoomSettings`, `StartRoom`, `GetLobbyContext`, `JoinDiscordChannelLobby`, `SetLobbyPassword`, `GetLobbyPassword`, `ShuffleTeams`
- Game: `StartGame`, `GetGameContext`, `PlaceBid`, `PassBid`, `GiveCard`, `PlayCard`, `LeaveGame`, `Rematch`, `VoteRematch`, `CancelRematchVote`, `GetRematchVote`

### Server -> Client
- Lobby: `RoomCreated`, `RoomJoined`, `LobbyUpdate`, `Kicked`
- Game: `GameCreated`, `GameStarted`, `UpdateContext`, `RoundSummary`, `ReconnectState`, `LeaveGame`, `RematchReady`, `RematchVoteUpdate`

## HTTP API (REST)

- `POST /api/token` exchanges a Discord OAuth code for an access token.
- `GET /api/GameData/skins` lists available card deck skins.

## Core Game Phases

`GameServer/src/game.rs` drives phases:
- `Start` -> `Auction` -> `IncreaseBet` (optional, when `allowRaise` is on) -> `CardDistribution` -> `Playing` -> `ShowTable` -> `GameOver`

AI agents should treat these as authoritative. UI logic should follow `GameContext.gamePhase`.

## Common Workflows

### Create and Start a Game
1. `CreateRoom(nickname)`
2. `JoinTeam(roomCode, isTeam1)` for all players
3. `StartRoom(roomCode)`
4. `GameCreated` event arrives, then `GameStarted`
5. Client receives `UpdateContext`

### Reconnect to an Active Game
- Client sends `userId` query param in the WebSocket URL.
- If that player sits at a table, the hub gives the place back and emits `ReconnectState`.
- Client should call `GetGameContext` after reconnect to refresh UI.

### Bidding and Play
- Auction winner can optionally raise (if `GameSettings.allowRaise`).
- Auction winner distributes extra cards to other players.
- Once all players have 6 cards, phase switches to `Playing`.
- A card from everyone -> `ShowTable`, then the server collects the trick after a pause.

## Diagnostics

- The server logs to the console; `RUST_LOG=debug` shows more. `GET /health` answers `ok`.
- Backend is the source of truth; always validate UI behavior against `GameContext`.
- If the game seems stuck, check the turn queue and phase changes in `game.rs`, and `run_table` in `hub.rs` (it plays bot turns and collects tricks).

## Tests

`make test` runs everything. In `GameServer`:
- `tests/engine.rs` — rules, scoring, state rewind
- `tests/bots.rs` — Python/Rust parity of bot features and forward pass (`ml/fixtures/bot_parity.json`), simulated games
- `tests/hub.rs` — rooms, reconnects, whole games through the hub
- `tests/replay.rs` — reading recorded games
- `tests/api.rs` — REST API and migrations on PostgreSQL; set `TEST_DATABASE_URL`, otherwise skipped
- Headless self-play: `make selfplay` / `--mode Standard` (`src/bin/selfplay.rs`), then train with `--mode Siadany` or `--mode Standard` into separate `bot-*.json` files

## Safe Areas for Extension

- UI: new pages or UI components can be added without touching backend logic. SolidJS components run once: read props and signals inside JSX or functions, never destructure props.
- Backend: new hub methods go into `Hub::handle` in `hub.rs`; return only minimal DTOs and never put another player's hand in them.
- Bots: improve `src/bot/heuristic.rs` without changing protocol, or retrain the neural bot (`ml/`, `src/bot/`). Keep `ml/tysiac_ml/encoding.py` and `src/bot/encoding.rs` in sync.

## Known Risks

- Each table has one lock. Hold it only for short, synchronous work and never across an `.await`.
- Removing all human players removes the game room; reconnection only works if a room still exists.
- Player count is enforced per game mode (Siadany requires 4; Standard allows 2-3).
