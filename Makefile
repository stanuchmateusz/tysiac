.PHONY: dev prod down logs config ml-deps train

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
