# AI Agent Operations Guide

This guide is optimized for AI agents working on this repository. It explains how to run the project, where to look first, and how to reason about the realtime game flow.

## Where to Look First

If you are new to the repo, read these files in order:
1. `GameServer/Program.cs` (startup, DI, CORS, SignalR)
2. `GameServer/GameHub.cs` (realtime API and orchestration)
3. `GameServer/Services/GameService.cs` (core game rules and phases)
4. `GameClient/src/services/GameService.tsx` (SignalR client wrapper)
5. `GameClient/src/App.tsx` (routes and page flow)
6. `GameServer/Controllers/DiscordAuthController.cs` (Discord OAuth token exchange)
7. `GameClient/src/services/DiscordActivityService.ts` (Discord embedded auth)

## Quick Run

Single config file: copy `.env.example` → `.env`, then:

```
make prod   # detached
make dev    # foreground
```

- Frontend (Nginx): http://localhost:5173
- Backend (Nginx proxied): http://localhost:5173/api/
- Backend direct: http://localhost:5224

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
- `VITE_BACKEND_URL` (default `/api` for Docker/nginx)
- `BACKEND_PORT` / `FRONTEND_PORT`
- `SKIN_CODES` — optional `skinId:code,skinId:code`; listed custom decks stay hidden in settings until the shared code is entered (validated by backend, codes stored in browser localStorage)
- `GAME_LOG_ENABLED` / `GAME_LOG_DIR` / `GAME_LOG_HOST_DIR` — optional JSONL trajectory dumps (oracle state + decisions) for future ML training; volume mounted on backend
- `AI_MODEL_ENABLED` / `AI_MODEL_PATH_SIADANY` / `AI_MODEL_PATH_STANDARD` / `AI_MODEL_PATH` / `AI_MODEL_HOST_DIR` / `AI_MODEL_PHASES` — optional neural bots per game mode (`ml/README.md`); falls back to the heuristic bot

Frontend `VITE_DISCORD_CLIENT_ID` / `VITE_DISCORD_REDIRECT_URI` are filled from the Discord fields at image build time. If client id is empty, Discord Activity features are disabled in the browser.

Custom decks: folders under `GameClient/customs/`; `skins.json` is regenerated on frontend container start.

## Realtime API Contract (SignalR)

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

`GameService` drives phases:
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
- Client sends `userId` query param in SignalR URL.
- Hub calls `TryToRestoreConnection` and, if successful, emits `ReconnectState`.
- Client should call `GetGameContext` after reconnect to refresh UI.

### Bidding and Play
- Auction winner can optionally raise (if `GameSettings.allowRaise`).
- Auction winner distributes extra cards to other players.
- Once all players have 6 cards, phase switches to `Playing`.
- Four cards -> `ShowTable`, then `CompleteTake()` runs on the server.

## Diagnostics

- Serilog writes to console by default.
- Backend is the source of truth; always validate UI behavior against `GameContext`.
- If the game seems stuck, check `Round.TurnQueue` and `GamePhase` transitions in `GameService`.

## Tests

Backend tests:
- `GameServer.Test/CardUtilsTests.cs` — card rule validation
- `GameServer.Test/NeuralBotTests.cs` — Python/C# parity of bot features and forward pass (`ml/fixtures/bot_parity.json`), plus full simulated games with model bots
- `GameServer.Test/SelfPlayTests.cs` — state rewind, hidden-card shuffle, rollout teacher
- Headless self-play: `make selfplay` / `--mode Standard` (`GameServer.SelfPlay`), then train with `--mode Siadany` or `--mode Standard` into separate `bot-*.json` files

## Safe Areas for Extension

- UI: new pages or UI components can be added without touching backend logic.
- Backend: new hub methods should coordinate with `GameService` and return only minimal DTOs.
- Bots: improve `AiService` heuristics without changing protocol, or retrain the neural bot (`ml/`, `GameServer/Services/Bot/`). Keep `ml/tysiac_ml/encoding.py` and `BotEncoding.cs` in sync.

## Known Risks

- The hub can run multiple bot turns in a tight loop; avoid long CPU work in hub context.
- Removing all human players removes the game room; reconnection only works if a room still exists.
- Player count is enforced per game mode (Siadany requires 4; Standard allows 2-3).
