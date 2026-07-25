.PHONY: dev prod down logs config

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
