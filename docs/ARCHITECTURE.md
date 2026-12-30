# Architecture

How to run the project and where things are: see [AGENTS.md](../AGENTS.md).

```
browser (SolidJS) ── nginx ─┬─ static files
                            └─ /api/* ── server (Rust) ── PostgreSQL (accounts, match history)
                                              └─ files: game state, game logs, session key
```

## Server

One process keeps every room and table in memory.

- **Hub** (`hub.rs`) maps connections to their send queues and room codes to tables. A client that does not keep up with its queue is disconnected and can come back.
- **Table** is a `Game` behind a mutex. Requests lock it, change it, send the new state and let go. Nothing awaits while holding the lock.
- **`run_table`** is a task per table that makes everything happen that no request causes: bot turns, collecting a trick after a pause. It sleeps while a human is to move or nobody is connected.
- **Checkpoints** (`persist.rs`) store every table in `GAME_STATE_DIR` after a change, so games survive a restart.
- **Logs** (`telemetry.rs`) append decisions to daily JSONL files on a separate thread. `replay.rs` reads them for replays and the admin panel.
- **Bots** (`bot/`) use a heuristic, or a neural network when a model is configured.

Database migrations run at startup and accept a database made by the earlier .NET server. So do passwords and passkeys; its sign-in cookies are not accepted.

## Realtime protocol

A WebSocket at `/gameHub?userId=<guest id>` with JSON text messages:

| Message | Direction | Meaning |
|---|---|---|
| `{"c": "<id>"}` | to client | first message: id of this connection |
| `{"i": 1, "m": "PlayCard", "a": ["CODE", "AS"]}` | to server | call a method |
| `{"i": 1, "r": <value>}` | to client | its result |
| `{"i": 1, "x": "<text>"}` | to client | its failure, to be shown to the player |
| `{"e": "UpdateContext", "a": [<value>]}` | to client | event |
| `{}` | to client | heartbeat every 15 s |

Events caused by a call arrive before its result. The client reconnects by itself; the server recognises the player by the session cookie or `userId` and sends `ReconnectState`. With `viewer=true` in the address it recognises nobody, which is how watching, replays and the admin panel connect.

## Client

- `services/Connection.ts` implements the protocol, `services/GameService.ts` wraps the methods.
- Pages load on demand; the lobby and the table are fetched while the menu is idle.
- `sameCards` in `utils/CardUtils.ts` returns the same object for the same card, so updates from the server touch only what changed on screen.
- Card dragging (`utils/drag.ts`), icons and charts are small own modules instead of libraries.
