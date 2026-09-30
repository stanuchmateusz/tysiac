.PHONY: dev prod down logs config ml-deps train selfplay eval-bot

# Foreground (logs in terminal)
dev:
	docker compose up --build

# Detached (typical server deploy)
prod:
	docker compose up --build -d

down:
	docker compose down

logs:
	docker compose logs -f

# Create .env from example if missing
config:
	@test -f .env || cp .env.example .env
	@echo "Edit .env — that is the only config file you need."

# Neural bot: install Python deps once, then train from ./game-logs into ./ml/models/bot.json
ml-deps:
	python3 -m pip install --target ml/.pydeps -r ml/requirements.txt

train:
	cd ml && PYTHONPATH=.pydeps python3 train.py $(ARGS)

# Headless Siadany games. Labels are rollout-search moves, written to ./game-logs.
# Scale with: make selfplay SELFPLAY_ARGS="--games 200 --rollouts 4 --workers 8"
SELFPLAY_ARGS ?= --games 20 --rollouts 4 --out ./game-logs
selfplay:
	dotnet run --project GameServer.SelfPlay -c Release -- $(SELFPLAY_ARGS)

# Model (seats of one team) vs the heuristic. Requires a trained ml/models/bot.json.
eval-bot:
	dotnet run --project GameServer.SelfPlay -c Release -- --eval --games 100 --model ml/models/bot.json $(EVAL_ARGS)
