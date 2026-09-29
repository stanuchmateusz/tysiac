## Custom deck skins

1. Create a folder here, e.g. `GameClient/customs/mydeck/`
2. Put 24 SVG cards inside (same filenames as `custom1/`: `AS.svg`, `KH.svg`, …)
3. Restart / rebuild frontend — `skins.json` is regenerated automatically on container start from this folder
4. Optional lock: in root `.env` set `SKIN_CODES=mydeck:YOURCODE` so the skin only appears in settings after entering the code

No manual `generate_skins_json` needed when using Docker.
