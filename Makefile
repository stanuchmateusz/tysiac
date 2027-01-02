.PHONY: dev prod down logs config test ml-deps train selfplay eval-bot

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

# Database tests run only when TEST_DATABASE_URL is set (the user must be allowed to create databases).
test:
	cargo test --manifest-path GameServer/Cargo.toml
	cd GameClient && npx tsc -b && npm test

SELFPLAY = cargo run --release --manifest-path GameServer/Cargo.toml --bin selfplay --

# Headless games. Labels are rollout-search moves. Train Siadany and Standard separately.
# Siadany: make selfplay
# Classic: make selfplay SELFPLAY_ARGS="--mode Standard --players 3 --games 200 --rollouts 4 --workers 8"
SELFPLAY_ARGS ?= --mode Siadany --games 20 --rollouts 4
selfplay:
	$(SELFPLAY) $(SELFPLAY_ARGS)

# Model vs heuristic. Point --model / --mode at the matching network.
eval-bot:
	$(SELFPLAY) --eval --games 100 --mode Siadany --model ml/models/bot-siadany.json $(EVAL_ARGS)
