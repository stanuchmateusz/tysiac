# Game trajectory logs (ML)

JSONL dumps of full games for future imitation learning / RL bots.

## Enable

In root `.env`:

```bash
GAME_LOG_ENABLED=true
GAME_LOG_DIR=/data/game-logs
GAME_LOG_HOST_DIR=./game-logs
```

Then `make prod`. Files appear on the host under `./game-logs/yyyy-MM-dd.jsonl`.

## Event types

| `eventType` | When |
|-------------|------|
| `game_start` | After deal + auction start |
| `round_start` | Start of each round |
| `decision` | Before Bid / Pass / GiveCard / PlayCard mutates state |
| `trick_end` | After a full trick is resolved |
| `round_end` | After scoring a round |
| `game_end` | Terminal scores |

Each event includes `gameId`, `roundIdx`, `stepIdx`, settings, and **`oracle`** (all seats’ hands, table, trump, bet, melds, scores).  
`decision` also has `actor`, `action`, and `legalActions`.
Self-play (`make selfplay`) sets `source` to `search` on teacher moves and `heuristic` on the rest.
Live games leave `source` empty. Train Siadany and Standard separately:
`python train.py --logs ../game-logs/siadany --include-bots --source search --mode Siadany`
(and the same with `standard` / `--mode Standard`).

## Training notes

- Oracle view is for supervised cloning / offline RL; at inference the agent should only see its own hand + public info.
- Filter `actor.isBot == false` if you want human demonstrations only.
- Schema version: `schemaVersion: 1` (`GameServer/Models/Telemetry/GameLogEvents.cs`).
- Training pipeline and serving the resulting bot: `ml/README.md`.
