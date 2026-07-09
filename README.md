# Tysiąc siadany
**Zmodyfikowana wersja znanej gry w Tysiąca**

## Build with:
* React + Tailwindcss for the client
* .NET 9 for the server
* Connection via signalR

## How to run:
I strongly recommend using docker. To run it just git clone the repo and use ```make prod ``` Default client adress is http://localhost:5173/
However if you want to run it without docker then keep in mind that in order to use custom decks you will need to run generate_skins_json.bat/sh script to update skins.json file, and have them in public/asstes/CUSTOM_SKIN_NAME folder

## Discord Activity integration
This project supports Discord Embedded Activity auth for identity.

### Frontend env vars (GameClient/.env)
* VITE_DISCORD_CLIENT_ID
* VITE_DISCORD_REDIRECT_URI

### Backend env vars (GameServer)
* DISCORD_CLIENT_ID
* DISCORD_CLIENT_SECRET
* DISCORD_REDIRECT_URI (optional, but recommended)
* DISCORD_BOT_TOKEN (optional — if empty, Discord bot is disabled)
* DISCORD_GUILD_ID (optional — faster slash command registration in dev)

### Discord developer portal settings
* Add the embedded app URL: https://your.domain.com
* Add the OAuth2 redirect URL (must match VITE_DISCORD_REDIRECT_URI)
* Allow the frontend origin in CORS: https://your.domain.com

### API endpoint
* POST /api/token - exchanges Discord OAuth2 code for an access token
## Custom decks
If you want to create your own deck, create a new folder in GameClient/customs (can be changed in "docker-compose.yml") and fill it with 24 svgs (just like "custom1")
## Todo:
* Bug when reconnecting, position of cards on the table is wrong (track who started the take?)
* Rebuild lobby backend:
    - Lobby - team mixing
* Better AI
* If game starts with bot players, table doesn't load until it's human player's turn
* Lobby leader sometimes doesnt change on page closed - check why
* Bot binds are broken sometimes
* Card playing queue system
* change default skin and card size for mobile devices

## Default Assets:
[Sounds](https://pixabay.com) \
[Cards](https://www.me.uk/cards/) 