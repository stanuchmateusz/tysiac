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
4. The server (`GameServer/src/bot/`) builds the same observation live, runs the forward pass in plain Rust
   and plays the best legal action. Any failure falls back to the heuristic bot.

## Generate games

`make selfplay` plays Siadany with four bots. Each logged move is chosen by finishing the current round
several times (hidden cards reshuffled from that player's point of view) and keeping the action with the
better score. The hardcoded heuristic is only the fast policy inside those hypothetical rounds, and it is
kept when search is not clearly better (`--margin`).

**Siadany and Standard (klasyczny) need separate runs and separate models.** Mixing them in one network
teaches the wrong seat count, partners, and meld rules. Self-play writes to `game-logs/siadany` or
`game-logs/standard` by default.

```bash
# Siadany (4 players, teams)
cargo run --release --manifest-path GameServer/Cargo.toml --bin selfplay -- --mode Siadany --games 200 --rollouts 4 --workers 8

# Klasyczny (2 or 3 solo players)
cargo run --release --manifest-path GameServer/Cargo.toml --bin selfplay -- --mode Standard --players 3 --games 200 --rollouts 4 --workers 8
```

`--rollouts 0` logs the heuristic itself. Do not train on that if the goal is a stronger bot.

After a model exists for that mode, pass it back so later rounds finish their hypotheticals with the
matching network: `--model ml/models/bot-siadany.json` (or `bot-standard.json`). Then train again.
Check with `--eval --mode … --model …`.

## Train

```bash
make ml-deps            # once: numpy + torch (CPU) into ml/.pydeps
# filter by mode so Siadany decisions never enter the Standard net (and vice versa)
python train.py --logs ../game-logs/siadany --include-bots --source search --mode Siadany
python train.py --logs ../game-logs/standard --include-bots --source search --mode Standard
```

`--mode` also sets the output file to `models/bot-siadany.json` or `models/bot-standard.json` unless
you pass `--out`. Useful flags: `--phases`, `--hidden`, `--dropout`, `--epochs`, `--patience`, `--val-frac`.

## Use in the game

In the root `.env`:

```bash
AI_MODEL_ENABLED=true
AI_MODEL_PATH_SIADANY=/data/ai-models/bot-siadany.json
AI_MODEL_PATH_STANDARD=/data/ai-models/bot-standard.json
AI_MODEL_HOST_DIR=./ml/models
# optional legacy single file (only used when neither per-mode path loads):
# AI_MODEL_PATH=/data/ai-models/bot.json
AI_MODEL_PHASES=Playing   # optional: let the heuristic keep phases with too little data
```

Then restart the backend. At the table, Siadany rooms load the Siadany net and classic rooms load the
Standard net. A missing file for one mode leaves that mode on the heuristic.

## Changing features

`encoding.py` and `GameServer/src/bot/encoding.rs` must stay identical. After changing either:

1. bump `FEATURE_VERSION` in both (the server rejects models with a different version),
2. run `PYTHONPATH=.pydeps python3 export_fixtures.py` to regenerate `fixtures/bot_parity.json`,
3. run `cargo test --test bots` in `GameServer` — it compares Rust features, logits and chosen actions with Python.
