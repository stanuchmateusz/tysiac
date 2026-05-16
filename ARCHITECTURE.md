# Architecture

This document explains how the Tysiac siadany codebase is structured and how the game flows end-to-end. It is intended as a deep-dive reference for AI agents working in this repository.

## System Overview

The project is a real-time, multiplayer card game with a React + TypeScript frontend and an ASP.NET Core backend using SignalR for realtime communication.

- Frontend: React 19 + Vite + TypeScript
- Backend: ASP.NET Core (.NET 9) + SignalR
- Realtime transport: SignalR hub at `/gameHub`
- Deployment: Docker Compose + Nginx proxy for `/api/`

## Component Map

- GameClient (frontend)
  - Entry: `src/main.tsx` -> `src/App.tsx`
  - Pages: Home, Lobby, Table, Rules, Terms, Privacy
  - Services: SignalR client wrapper in `src/services/GameService.tsx`
  - Models: frontend typings in `src/pages/Models.tsx`
- GameServer (backend)
  - Entry: `Program.cs`
  - SignalR hub: `GameHub.cs`
  - Game flow: `Services/GameService.cs`
  - Managers: `Services/GameManager.cs`, `Services/LobbyManager.cs`
  - AI: `Services/AiService.cs`
  - Tests: `GameServer.Test/CardUtilsTests.cs`

## Backend Architecture

### Startup and Hosting

`Program.cs` sets up:
- Serilog logging
- SignalR hub
- CORS policy (allowed origins come from `appsettings.json`)
- DI singletons for `GameManager` and `LobbyManager`

### SignalR Hub (GameHub)

`GameHub` is the realtime API. Key behaviors:
- Connection restore: if `userId` is passed in the query, the hub attempts to reattach to a running game
- Lobby lifecycle: create/join rooms, set teams, add bots, update settings
- Game lifecycle: start game, bid, distribute cards, play cards, leave game

Important events and methods:
- Server -> client: `RoomCreated`, `RoomJoined`, `LobbyUpdate`, `GameCreated`, `GameStarted`, `UpdateContext`, `RoundSummary`, `MessageRecieve`, `ReconnectState`, `Kicked`
- Client -> server: `CreateRoom`, `JoinRoom`, `JoinTeam`, `LeaveTeam`, `AddBots`, `KickPlayer`, `StartRoom`, `StartGame`, `PlaceBid`, `PassBid`, `GiveCard`, `PlayCard`, `GetLobbyContext`, `GetGameContext`, `SendMessage`, `LeaveGame`

### Game Managers

- `GameManager` owns active games keyed by room code.
  - On disconnect, it pauses games and removes rooms if all humans left.
  - On reconnect, it reassigns the user to a new connection id.
- `LobbyManager` owns lobbies keyed by room code.
  - It creates rooms, joins players, assigns teams, and removes empty lobbies.

### Core Game Flow (GameService)

`GameService` holds the entire game state and enforces rules. Key concepts:
- Four players are fixed as P1..P4 and paired into Team1 and Team2.
- Phases: `Start` -> `Auction` -> `IncreaseBet` -> `CardDistribution` -> `Playing` -> `ShowTable` -> `GameOver`
- Round state is tracked in a `Round` object (turn queue, cards on table, melds, points).

Key transitions:
- `StartGame()` deals cards and enters `Auction`.
- `PlaceBid()` / `PassBid()` drive auction and optional `IncreaseBet`.
- `DistributeCard()` handles the auction winner distributing extra cards.
- `PlayCard()` validates and records a play, then either advances turn or enters `ShowTable`.
- `CompleteTake()` resolves a trick, updates points, and advances to the next trick or ends round.
- `EndRound()` updates cumulative scores and either starts a new round or ends the game.

Scoring logic highlights:
- Bids must be divisible by 10 and higher than the current bet.
- Melds (King + Queen of same suit) set or queue trump suit.
- Round scoring uses a 900-point threshold before the non-bidding team can score.

### AI (AiService)

`AiService` runs bot decisions based on current phase:
- Auction: bid or pass based on hand evaluation
- IncreaseBet: either increase bid or pass
- CardDistribution: choose which card to give to each neighbor
- Playing: choose a legal card, prefer highest valid play

The hub runs a bot loop after each update if the current player is a bot, with a delay between moves.

## Frontend Architecture

### App Entry and Routing

- Entry: `src/main.tsx`
- Routes: `src/App.tsx`
  - `/` and `/join/:joinCode?` -> Home
  - `/lobby/:gameCode` -> Lobby
  - `/game/:gameCode` -> Table

### SignalR Client Wrapper

`src/services/GameService.tsx` manages the SignalR connection.
- It builds a connection to `VITE_BACKEND_URL`.
- If a `userId` cookie exists, it is sent as `?userId=...` to allow reconnection.
- It exposes `createRoom`, `joinRoom`, and the basic event subscriptions used by the UI.

### Shared Models

`src/pages/Models.tsx` defines frontend versions of:
- `GameContext`, `GameUserContext`, `LobbyContext`
- `GameSettings`, `Card`, `RoundSummary`

These map directly to backend DTOs in `GameServer/Models/Context`.

## Deployment and Runtime

### Docker and Nginx

- Compose files define `backend` and `frontend` services.
- `GameClient/nginx.conf.template`:
  - Serves the React build.
  - Proxies `/api/*` to the backend at `http://backend:5000/`.

### Environment and Config

- CORS allowed origins are configured in `GameServer/appsettings.json` under `Cors:Origins`.
- Discord OAuth values are passed via environment variables in Compose:
  - `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_REDIRECT_URI`

## Testing

`GameServer.Test/CardUtilsTests.cs` covers `CardUtils.CanPlay()` behavior in common scenarios.

## Key Invariants and Pitfalls

- Rooms are removed when all human players disconnect.
- `GameService.SortCards()` skips bots, so bot hands are not re-ordered.
- Connection restore relies on `userId` from the query string and can rebind to the first matching game.
- `GameService` assumes exactly 4 players; start will throw otherwise.
- `GameHub.NotifyUpdatedGameState()` can run multiple bot turns in a loop; avoid long blocking work on the hub thread.
