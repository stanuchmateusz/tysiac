//! Discord bot with the `/lobby` command, which ties a room to a channel.

use std::sync::Arc;
use std::time::Duration;

use anyhow::{Context, bail};
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio_tungstenite::tungstenite::Message;

use crate::card::GameMode;
use crate::hub::Hub;

const API: &str = "https://discord.com/api/v10";
const GATEWAY: &str = "wss://gateway.discord.gg/?v=10&encoding=json";
const INTENT_GUILDS: u32 = 1;
const EPHEMERAL: u32 = 64;

pub struct Bot {
    pub token: String,
    pub guild: Option<String>,
    pub hub: Arc<Hub>,
    pub http: reqwest::Client,
}

pub struct Say {
    pub text: String,
    /// Only the person who used the command sees it.
    pub private: bool,
}

fn private(text: impl Into<String>) -> Say {
    Say { text: text.into(), private: true }
}

fn public(text: impl Into<String>) -> Say {
    Say { text: text.into(), private: false }
}

impl Bot {
    /// Stays connected until Discord refuses the token.
    pub async fn run(self) {
        let mut wait = 1;
        loop {
            let started = std::time::Instant::now();
            match self.session().await {
                Ok(true) => tracing::info!("Discord asked the bot to reconnect"),
                Ok(false) => {
                    tracing::error!("Discord refused the bot's token or settings, the bot is off");
                    return;
                }
                Err(error) => tracing::warn!(%error, "Discord bot disconnected"),
            }
            wait = if started.elapsed() > Duration::from_secs(60) { 1 } else { (wait * 2).min(300) };
            tokio::time::sleep(Duration::from_secs(wait)).await;
        }
    }

    /// One gateway connection. `Ok(false)` means trying again makes no sense.
    async fn session(&self) -> anyhow::Result<bool> {
        let (mut socket, _) = tokio_tungstenite::connect_async(GATEWAY).await?;
        let hello = socket.next().await.context("closed before hello")??;
        let hello: Value = serde_json::from_str(hello.to_text()?)?;
        let interval = hello["d"]["heartbeat_interval"].as_u64().context("no heartbeat interval")?;
        let mut heartbeat = tokio::time::interval(Duration::from_millis(interval.max(1000)));
        let identify = json!({"op": 2, "d": {
            "token": self.token,
            "intents": INTENT_GUILDS,
            "properties": {"os": "linux", "browser": "tysiac", "device": "tysiac"},
        }});
        socket.send(Message::text(identify.to_string())).await?;

        let mut sequence = Value::Null;
        let mut answered = true;
        loop {
            let message = tokio::select! {
                _ = heartbeat.tick() => {
                    if !answered {
                        bail!("no heartbeat from Discord");
                    }
                    answered = false;
                    socket.send(Message::text(json!({"op": 1, "d": sequence}).to_string())).await?;
                    continue;
                }
                message = socket.next() => message.context("connection closed")??,
            };
            let payload: Value = match message {
                Message::Text(text) => serde_json::from_str(&text)?,
                Message::Close(frame) => {
                    let code = frame.map_or(0, |f| u16::from(f.code));
                    // Bad token, shard, API version or intents.
                    return Ok(!matches!(code, 4004 | 4010..=4014));
                }
                _ => continue,
            };
            if !payload["s"].is_null() {
                sequence = payload["s"].clone();
            }
            match (payload["op"].as_u64(), payload["t"].as_str()) {
                (Some(0), Some("READY")) => {
                    tracing::info!("Discord bot started");
                    let app = payload["d"]["application"]["id"].as_str().context("no application id")?;
                    if let Err(error) = self.register_commands(app).await {
                        tracing::error!(%error, "Failed to register Discord commands");
                    }
                }
                (Some(0), Some("INTERACTION_CREATE")) => {
                    if let Err(error) = self.interact(&payload["d"]).await {
                        tracing::error!(%error, "Failed to answer a Discord command");
                    }
                }
                (Some(1), _) => {
                    socket.send(Message::text(json!({"op": 1, "d": sequence}).to_string())).await?;
                }
                (Some(7 | 9), _) => return Ok(true),
                (Some(11), _) => answered = true,
                _ => {}
            }
        }
    }

    async fn post(&self, path: &str, body: &Value) -> anyhow::Result<()> {
        let request = self.http.post(format!("{API}{path}")).header("Authorization", format!("Bot {}", self.token));
        request.json(body).send().await?.error_for_status().map_err(reqwest::Error::without_url)?;
        Ok(())
    }

    async fn register_commands(&self, app: &str) -> anyhow::Result<()> {
        let sub = |name: &str, description: &str, options: Value| {
            json!({"type": 1, "name": name, "description": description, "options": options})
        };
        let user = json!([{
            "type": 6, "name": "user", "description": "Użytkownik do zaproszenia", "required": false
        }]);
        let command = json!({"name": "lobby", "type": 1, "description": "Zarządzaj lobby Tysiąc", "options": [
            sub("create", "Utwórz lobby dla tego kanału", json!([])),
            sub("join", "Dołącz do lobby tego kanału", json!([])),
            sub("invite", "Zaproś graczy do lobby (tylko host)", user),
            sub("info", "Informacje o lobby tego kanału", json!([])),
            sub("list", "Lista publicznych lobby", json!([])),
            sub("close", "Zamknij lobby kanału (tylko host)", json!([])),
        ]});
        let scope = self.guild.as_ref().map_or(String::new(), |guild| format!("/guilds/{guild}"));
        self.post(&format!("/applications/{app}{scope}/commands"), &command).await?;
        tracing::info!(guild = self.guild, "Registered Discord commands");
        Ok(())
    }

    async fn interact(&self, interaction: &Value) -> anyhow::Result<()> {
        if interaction["type"] != 2 || interaction["data"]["name"] != "lobby" {
            return Ok(());
        }
        let say = answer(&self.hub, interaction);
        let (id, token) = (interaction["id"].as_str().context("no id")?, interaction["token"].as_str().context("no token")?);
        let flags = if say.private { EPHEMERAL } else { 0 };
        let body = json!({"type": 4, "data": {"content": say.text, "flags": flags}});
        self.post(&format!("/interactions/{id}/{token}/callback"), &body).await
    }
}

/// Runs a `/lobby` command and returns what to say.
pub fn answer(hub: &Hub, interaction: &Value) -> Say {
    let command = &interaction["data"]["options"][0];
    let name = command["name"].as_str().unwrap_or("");
    if name == "list" {
        return list(hub);
    }
    if !["create", "join", "invite", "info", "close"].contains(&name) {
        return private("Nieznana podkomenda.");
    }
    // `member` in servers, `user` in direct messages.
    let user = interaction["member"]["user"]["id"].as_str().or(interaction["user"]["id"].as_str());
    let (Some(channel), Some(user)) = (interaction["channel_id"].as_str(), user) else {
        return private("Ta komenda działa tylko na kanale serwera.");
    };
    if name == "create" {
        return match hub.open_discord_lobby(channel, user) {
            Ok(code) => public(format!(
                "Lobby utworzone! Kod: **{code}**\n\
                 Otwórz Activity **Tysiąc**, aby dołączyć jako host.\n\
                 Inni gracze mogą użyć `/lobby join` w tym kanale, a następnie otworzyć Activity."
            )),
            Err(code) => private(format!("Kanał ma już aktywne lobby (kod: {code}).")),
        };
    }

    let Some(lobby) = hub.discord.lock().get(channel).cloned() else {
        return private(match name {
            "join" => "Brak aktywnego lobby na tym kanale. Użyj `/lobby create`.",
            _ => "Brak aktywnego lobby na tym kanale.",
        });
    };
    let code = &lobby.room_code;
    match name {
        "join" => {
            hub.discord.lock().invite(channel, [user.to_owned()]);
            private(format!("Zapisano do lobby **{code}**.\nOtwórz Activity **Tysiąc**, aby dołączyć do gry."))
        }
        "invite" if lobby.host != user => private("Tylko host może zapraszać graczy."),
        "invite" => {
            let options = command["options"].as_array().into_iter().flatten();
            let guests: Vec<String> =
                options.filter(|o| o["name"] == "user").filter_map(|o| Some(o["value"].as_str()?.to_owned())).collect();
            if guests.is_empty() {
                return private("Podaj co najmniej jednego użytkownika (opcja `user`).");
            }
            let mentions = guests.iter().map(|id| format!("<@{id}>")).collect::<Vec<_>>().join(", ");
            let added = hub.discord.lock().invite(channel, guests);
            public(format!("Zaproszono {added} graczy do lobby **{code}**: {mentions}"))
        }
        "info" => private(format!(
            "**Lobby {code}**\nHost: <@{}>\nZaproszeni: {}\nStatus: {}\nUtworzono: <t:{}:R>",
            lobby.host,
            lobby.invited.len(),
            if hub.lobby_exists(code) { "gracze w lobby" } else { "oczekiwanie na Activity" },
            lobby.created_at
        )),
        _ if !hub.discord.lock().close(channel, user) => private("Tylko host może zamknąć lobby."),
        _ => public(format!("Lobby **{code}** zostało zamknięte.")),
    }
}

fn list(hub: &Hub) -> Say {
    let lobbies = hub.public_lobbies();
    if lobbies.is_empty() {
        return private("Brak publicznych lobby.");
    }
    let lines = lobbies.iter().take(10).map(|l| {
        let mode = GameMode::from_code(l.game_mode as i64).map_or("", GameMode::name);
        let lock = if l.has_password { " 🔒" } else { "" };
        format!("**{}** — {}/{} graczy ({mode}){lock}", l.code, l.player_count, l.max_players)
    });
    private(format!("Publiczne lobby:\n{}", lines.collect::<Vec<_>>().join("\n")))
}
