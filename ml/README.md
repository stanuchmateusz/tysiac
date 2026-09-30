# Neural bot (behaviour cloning)

Trains a policy network on decisions recorded in `game-logs/` (see `docs/GAME_LOGS.md`) and serves it
from the backend in place of the hardcoded `AiService` heuristic.

## Pipeline

1. `tysiac_ml/logs.py` replays each game and rebuilds the **acting player's view** for every `decision`
   event: own hand, table, cards already played this round, cards they gave away, trump, melds, bids, scores.
   Hidden information (other hands, musik) is never used.
2. `tysiac_ml/encoding.py` turns that observation into a 373-float vector and maps actions to one of
   151 outputs (24 plays, 24×4 gives, pass, 30 bid levels).
3. `train.py` trains an MLP with cross-entropy over **legal actions only**, holding out whole games for
   validation, and exports weights as JSON.
4. The server (`GameServer/Services/Bot/`) builds the same observation live, runs the forward pass in plain C#
   and plays the best legal action. Any failure falls back to the heuristic bot.

## Generate games

`make selfplay` plays Siadany with four bots and writes `./game-logs`. Each logged move is chosen by
finishing the current round several times (hidden cards reshuffled from that player's point of view)
and keeping the action with the better score. The hardcoded heuristic is only the fast policy inside
those hypothetical rounds, and it is kept when search is not clearly better (`--margin`).

```bash
make selfplay
make selfplay SELFPLAY_ARGS="--games 200 --rollouts 4 --workers 8"
```

`--rollouts 0` logs the heuristic itself. Do not train on that if the goal is a stronger bot.

After a model exists, pass it back in so later rounds finish their hypotheticals with the network
instead of the heuristic: `--model ml/models/bot.json`. Then train again. Check progress with
`make eval-bot` (model team vs heuristic team).

## Train

```bash
make ml-deps            # once: numpy + torch (CPU) into ml/.pydeps
make train              # reads ./game-logs, writes ml/models/bot.json
make train ARGS="--include-bots --source search"   # self-play teacher labels
make train ARGS="--phases Playing --hidden 128"   # e.g. only card play, smaller net
```

Useful flags: `--include-bots` (also imitate current bots; default humans only), `--phases`, `--hidden`,
`--dropout`, `--epochs`, `--patience`, `--val-frac`. The script prints validation accuracy per phase next to
the accuracy of a random legal move, so you can see whether a phase has learned anything.

## Use in the game

In the root `.env`:

```bash
AI_MODEL_ENABLED=true
AI_MODEL_PATH=/data/ai-models/bot.json
AI_MODEL_HOST_DIR=./ml/models
AI_MODEL_PHASES=Playing   # optional: let the heuristic keep phases with too little data
```

Then `make prod`. The model is loaded at startup; restart the backend after retraining.

## Changing features

`encoding.py` and `GameServer/Services/Bot/BotEncoding.cs` must stay identical. After changing either:

1. bump `FEATURE_VERSION` in both (the server rejects models with a different version),
2. run `PYTHONPATH=.pydeps python3 export_fixtures.py` to regenerate `fixtures/bot_parity.json`,
3. run `dotnet test GameServer.Test` — `NeuralBotTests` compares C# features, logits and chosen actions with Python.
