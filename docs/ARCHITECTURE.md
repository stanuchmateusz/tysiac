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

### Development

```
make dev
```

- Frontend: http://localhost:5173
- Backend: http://localhost:5224

### Production

```
make prod
```

- Frontend (Nginx): http://localhost:5173
- Backend (Nginx proxied): http://localhost:5173/api/

## Environment Variables

Set these in Compose if you need Discord OAuth working:
- `DISCORD_CLIENT_ID`
- `DISCORD_CLIENT_SECRET`
- `DISCORD_REDIRECT_URI`

Frontend uses `VITE_BACKEND_URL` plus `VITE_DISCORD_CLIENT_ID` and `VITE_DISCORD_REDIRECT_URI` from the `.env.*` file selected by the Docker build arg.

## Realtime API Contract (SignalR)

### Client -> Server
- Lobby: `CreateRoom`, `JoinRoom`, `JoinTeam`, `LeaveTeam`, `AddBots`, `KickPlayer`, `UpdateRoomSettings`, `StartRoom`, `GetLobbyContext`, `SendMessage`, `SetLobbyPassword`, `GetLobbyPassword`, `ShuffleTeams`
- Game: `StartGame`, `GetGameContext`, `PlaceBid`, `PassBid`, `GiveCard`, `PlayCard`, `LeaveGame`, `Rematch`, `VoteRematch`, `CancelRematchVote`, `GetRematchVote`

### Server -> Client
- Lobby: `RoomCreated`, `RoomJoined`, `LobbyUpdate`, `Kicked`
- Game: `GameCreated`, `GameStarted`, `UpdateContext`, `RoundSummary`, `ReconnectState`, `LeaveGame`, `RematchReady`, `RematchVoteUpdate`
- Chat: `MessageRecieve`

## HTTP API (REST)

- `POST /api/token` exchanges a Discord OAuth code for an access token.
- `POST /api/auth/register/password` registers a new account with username and password.
- `POST /api/auth/login/password` logs in with username or email and password.
- `POST /api/auth/google` authenticates using Google OAuth (code, idToken, or accessToken).
- `GET /api/auth/config` returns public OAuth configuration.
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

Backend tests are limited to card rule validation:
- `GameServer.Test/CardUtilsTests.cs`

## Safe Areas for Extension

- UI: new pages or UI components can be added without touching backend logic.
- Backend: new hub methods should coordinate with `GameService` and return only minimal DTOs.
- Bots: improve `AiService` heuristics without changing protocol.

## Known Risks

- The hub can run multiple bot turns in a tight loop; avoid long CPU work in hub context.
- Removing all human players removes the game room; reconnection only works if a room still exists.
- Player count is enforced per game mode (Siadany requires 4; Standard allows 2-3).
