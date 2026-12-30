//! Accounts and match history in PostgreSQL. Tables are the ones the .NET server created.

use std::str::FromStr;

use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::postgres::{PgConnectOptions, PgPool, PgPoolOptions};
use uuid::Uuid;

use crate::game::{Game, Seat};

pub type Result<T> = std::result::Result<T, sqlx::Error>;

#[derive(Clone)]
pub struct Db {
    pool: PgPool,
}

#[derive(sqlx::FromRow, Clone, Debug)]
#[sqlx(rename_all = "PascalCase")]
pub struct User {
    pub id: Uuid,
    pub display_name: String,
    pub avatar: Option<String>,
    pub email: Option<String>,
    pub password_hash: Option<String>,
    pub discord_user_id: Option<String>,
    pub google_subject_id: Option<String>,
    pub has_passkey: bool,
}

#[derive(Default, Debug)]
pub struct NewUser {
    pub id: Uuid,
    pub display_name: String,
    pub avatar: Option<String>,
    pub email: Option<String>,
    pub password_hash: Option<String>,
    pub discord_user_id: Option<String>,
    pub google_subject_id: Option<String>,
}

#[derive(sqlx::FromRow, Clone, Debug)]
#[sqlx(rename_all = "PascalCase")]
pub struct Passkey {
    pub id: Uuid,
    pub user_id: Uuid,
    pub credential_id: Vec<u8>,
    pub public_key: Vec<u8>,
    pub sign_count: i64,
}

#[derive(Debug, Clone)]
pub struct NewPasskey {
    pub credential_id: Vec<u8>,
    pub public_key: Vec<u8>,
    pub sign_count: i64,
    pub aaguid: Option<Uuid>,
    pub transports: Option<String>,
}

pub struct FinishedMatch {
    pub game_id: String,
    pub room_code: String,
    pub game_mode: &'static str,
    pub seats: Vec<FinishedSeat>,
}

pub struct FinishedSeat {
    pub player_id: String,
    pub nickname: String,
    pub team: &'static str,
    pub final_score: i32,
    pub is_winner: bool,
    pub is_bot: bool,
}

impl FinishedMatch {
    pub fn of(game: &Game) -> FinishedMatch {
        let core = &game.core;
        let winners = core.winners();
        FinishedMatch {
            game_id: game.game_id.clone(),
            room_code: game.code.clone(),
            game_mode: core.settings.mode.name(),
            seats: game
                .players
                .iter()
                .enumerate()
                .map(|(seat, player)| {
                    let team = core.team_of(seat as Seat);
                    FinishedSeat {
                        player_id: player.id.clone(),
                        nickname: player.nickname.chars().take(25).collect(),
                        team: team.name(),
                        final_score: core.total(team),
                        is_winner: winners.contains(&team),
                        is_bot: player.is_bot,
                    }
                })
                .collect(),
        }
    }
}

#[derive(sqlx::FromRow, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RankingEntry {
    pub user_id: Uuid,
    pub display_name: String,
    pub games: i64,
    pub wins: i64,
    pub score_sum: i64,
    pub average_score: f64,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MatchView {
    pub game_id: String,
    pub room_code: String,
    pub game_mode: String,
    pub ended_at: DateTime<Utc>,
    pub final_score: i32,
    pub won: bool,
    pub team: String,
    pub seats: Vec<MatchSeat>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MatchSeat {
    pub nickname: String,
    pub team: String,
    pub final_score: i32,
    pub is_winner: bool,
    pub is_bot: bool,
}

/// Each migration runs once, in its own transaction. Names are the ones Entity Framework recorded,
/// so a database made by the .NET server continues where it was.
const MIGRATIONS: [(&str, &str); 2] = [
    ("20261002190000_InitialAccounts", include_str!("migrations/1_accounts.sql")),
    ("20261006120000_AddPasswordAndGoogleAuth", include_str!("migrations/2_password_and_google.sql")),
];

/// How many games one page of the history has.
pub const MATCHES_PAGE: i64 = 10;

const USER: &str = r#"SELECT u."Id", u."DisplayName", u."Avatar", u."Email", u."PasswordHash", u."DiscordUserId",
    u."GoogleSubjectId", EXISTS (SELECT 1 FROM "PasskeyCredentials" p WHERE p."UserId" = u."Id") AS "HasPasskey"
    FROM "Users" u"#;

/// Reads either a `postgres://` address or the `Host=..;Port=..` form used by .NET.
pub fn parse_connection_string(raw: &str) -> anyhow::Result<PgConnectOptions> {
    if raw.starts_with("postgres://") || raw.starts_with("postgresql://") {
        return Ok(PgConnectOptions::from_str(raw)?);
    }
    let mut options = PgConnectOptions::new_without_pgpass();
    for part in raw.split(';').map(str::trim).filter(|p| !p.is_empty()) {
        let (key, value) = part.split_once('=').ok_or_else(|| anyhow::anyhow!("no '=' in the connection string"))?;
        let value = value.trim();
        options = match key.trim().to_lowercase().replace(' ', "").as_str() {
            "host" | "server" => options.host(value),
            "port" => options.port(value.parse()?),
            "database" | "db" => options.database(value),
            "username" | "userid" | "user" => options.username(value),
            "password" => options.password(value),
            "sslmode" => options.ssl_mode(value.to_lowercase().parse()?),
            other => {
                tracing::warn!(setting = other, "Ignoring an unsupported connection string setting");
                options
            }
        };
    }
    Ok(options)
}

pub fn is_duplicate(error: &sqlx::Error) -> bool {
    error.as_database_error().is_some_and(|e| e.is_unique_violation())
}

impl Db {
    pub async fn connect(options: PgConnectOptions) -> Result<Db> {
        let pool = PgPoolOptions::new().max_connections(20).connect_with(options).await?;
        let db = Db { pool };
        db.migrate().await?;
        Ok(db)
    }

    async fn migrate(&self) -> Result<()> {
        let mut tx = self.pool.begin().await?;
        // Two servers starting at once must not both create the tables.
        sqlx::query("SELECT pg_advisory_xact_lock(7450001)").execute(&mut *tx).await?;
        sqlx::raw_sql(
            r#"CREATE TABLE IF NOT EXISTS "__EFMigrationsHistory" (
                "MigrationId" character varying(150) NOT NULL PRIMARY KEY,
                "ProductVersion" character varying(32) NOT NULL)"#,
        )
        .execute(&mut *tx)
        .await?;
        for (name, script) in MIGRATIONS {
            let done: bool =
                sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = $1)"#)
                    .bind(name)
                    .fetch_one(&mut *tx)
                    .await?;
            if !done {
                tracing::info!(name, "Applying a database migration");
                sqlx::raw_sql(script).execute(&mut *tx).await?;
                sqlx::query(r#"INSERT INTO "__EFMigrationsHistory" VALUES ($1, 'tysiac-server')"#)
                    .bind(name)
                    .execute(&mut *tx)
                    .await?;
            }
        }
        tx.commit().await
    }

    // --- accounts ---

    async fn user_where(&self, condition: &str, value: &str) -> Result<Option<User>> {
        sqlx::query_as(&format!("{USER} WHERE {condition}")).bind(value).fetch_optional(&self.pool).await
    }

    pub async fn user(&self, id: Uuid) -> Result<Option<User>> {
        sqlx::query_as(&format!(r#"{USER} WHERE u."Id" = $1"#)).bind(id).fetch_optional(&self.pool).await
    }

    pub async fn user_by_discord(&self, id: &str) -> Result<Option<User>> {
        self.user_where(r#"u."DiscordUserId" = $1"#, id).await
    }

    pub async fn user_by_google(&self, sub: &str) -> Result<Option<User>> {
        self.user_where(r#"u."GoogleSubjectId" = $1"#, sub).await
    }

    pub async fn user_by_email(&self, email: &str) -> Result<Option<User>> {
        self.user_where(r#"u."Email" = $1"#, email).await
    }

    /// By e-mail or nickname. An e-mail match wins.
    pub async fn user_by_login(&self, login: &str) -> Result<Option<User>> {
        let condition = r#"lower(u."Email") = lower($1) OR lower(u."DisplayName") = lower($1)
            ORDER BY lower(u."Email") = lower($1) DESC NULLS LAST, u."CreatedAt" LIMIT 1"#;
        self.user_where(condition, login).await
    }

    pub async fn name_taken(&self, name: &str, except: Option<Uuid>) -> Result<bool> {
        sqlx::query_scalar(
            r#"SELECT EXISTS (SELECT 1 FROM "Users"
               WHERE lower("DisplayName") = lower($1) AND "Id" IS DISTINCT FROM $2)"#,
        )
        .bind(name)
        .bind(except)
        .fetch_one(&self.pool)
        .await
    }

    pub async fn add_user(&self, user: &NewUser, passkey: Option<&NewPasskey>) -> Result<()> {
        let mut tx = self.pool.begin().await?;
        sqlx::query(
            r#"INSERT INTO "Users" ("Id", "DisplayName", "Avatar", "Email", "PasswordHash", "DiscordUserId",
               "GoogleSubjectId", "CreatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, now())"#,
        )
        .bind(user.id)
        .bind(&user.display_name)
        .bind(&user.avatar)
        .bind(&user.email)
        .bind(&user.password_hash)
        .bind(&user.discord_user_id)
        .bind(&user.google_subject_id)
        .execute(&mut *tx)
        .await?;
        if let Some(passkey) = passkey {
            insert_passkey(&mut tx, user.id, passkey).await?;
        }
        tx.commit().await
    }

    /// Saves every editable field of `user`.
    pub async fn save_user(&self, user: &User) -> Result<()> {
        sqlx::query(
            r#"UPDATE "Users" SET "DisplayName" = $2, "Avatar" = $3, "Email" = $4, "PasswordHash" = $5,
               "DiscordUserId" = $6, "GoogleSubjectId" = $7 WHERE "Id" = $1"#,
        )
        .bind(user.id)
        .bind(&user.display_name)
        .bind(&user.avatar)
        .bind(&user.email)
        .bind(&user.password_hash)
        .bind(&user.discord_user_id)
        .bind(&user.google_subject_id)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    /// Remembers the name an account plays under, unless someone else has it. Returns the saved avatar.
    pub async fn rename_for_play(&self, id: Uuid, name: &str) -> Result<Option<String>> {
        sqlx::query(
            r#"UPDATE "Users" SET "DisplayName" = $2 WHERE "Id" = $1 AND "DisplayName" <> $2
               AND NOT EXISTS (SELECT 1 FROM "Users" WHERE lower("DisplayName") = lower($2) AND "Id" <> $1)"#,
        )
        .bind(id)
        .bind(name)
        .execute(&self.pool)
        .await?;
        let avatar: Option<Option<String>> = sqlx::query_scalar(r#"SELECT "Avatar" FROM "Users" WHERE "Id" = $1"#)
            .bind(id)
            .fetch_optional(&self.pool)
            .await?;
        Ok(avatar.flatten())
    }

    /// Passkeys go with the account. Played matches stay, without a link to it.
    pub async fn delete_user(&self, id: Uuid) -> Result<()> {
        sqlx::query(r#"DELETE FROM "Users" WHERE "Id" = $1"#).bind(id).execute(&self.pool).await?;
        Ok(())
    }

    // --- passkeys ---

    pub async fn passkey(&self, credential_id: &[u8]) -> Result<Option<Passkey>> {
        sqlx::query_as(
            r#"SELECT "Id", "UserId", "CredentialId", "PublicKey", "SignCount" FROM "PasskeyCredentials"
               WHERE "CredentialId" = $1"#,
        )
        .bind(credential_id)
        .fetch_optional(&self.pool)
        .await
    }

    pub async fn passkey_ids(&self, user: Uuid) -> Result<Vec<Vec<u8>>> {
        sqlx::query_scalar(r#"SELECT "CredentialId" FROM "PasskeyCredentials" WHERE "UserId" = $1"#)
            .bind(user)
            .fetch_all(&self.pool)
            .await
    }

    /// Adds a passkey, or updates it when this user already registered the same one.
    pub async fn add_passkey(&self, user: Uuid, passkey: &NewPasskey) -> Result<()> {
        let mut tx = self.pool.begin().await?;
        insert_passkey(&mut tx, user, passkey).await?;
        tx.commit().await
    }

    pub async fn set_sign_count(&self, passkey: Uuid, count: i64) -> Result<()> {
        sqlx::query(r#"UPDATE "PasskeyCredentials" SET "SignCount" = $2 WHERE "Id" = $1"#)
            .bind(passkey)
            .bind(count)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    // --- matches ---

    /// Recording the same game again changes nothing.
    pub async fn record_match(&self, finished: &FinishedMatch) -> Result<()> {
        let mut tx = self.pool.begin().await?;
        let id: Option<Uuid> = sqlx::query_scalar(
            r#"INSERT INTO "FinishedGames" ("Id", "GameId", "RoomCode", "GameMode", "EndedAt")
               VALUES ($1, $2, $3, $4, now()) ON CONFLICT ("GameId") DO NOTHING RETURNING "Id""#,
        )
        .bind(Uuid::new_v4())
        .bind(&finished.game_id)
        .bind(finished.room_code.chars().take(16).collect::<String>())
        .bind(finished.game_mode)
        .fetch_optional(&mut *tx)
        .await?;
        let Some(id) = id else { return Ok(()) };
        for (seat, player) in finished.seats.iter().enumerate() {
            // Guests have ids too, so the account link comes from the Users table.
            let account = (!player.is_bot).then(|| Uuid::parse_str(&player.player_id).ok()).flatten();
            sqlx::query(
                r#"INSERT INTO "FinishedGameSeats" ("Id", "FinishedGameId", "UserId", "PlayerId", "Nickname", "Team",
                   "FinalScore", "IsWinner", "IsBot", "Seat")
                   VALUES ($1, $2, (SELECT "Id" FROM "Users" WHERE "Id" = $3), $4, $5, $6, $7, $8, $9, $10)"#,
            )
            .bind(Uuid::new_v4())
            .bind(id)
            .bind(account)
            .bind(player.player_id.chars().take(64).collect::<String>())
            .bind(&player.nickname)
            .bind(player.team)
            .bind(player.final_score)
            .bind(player.is_winner)
            .bind(player.is_bot)
            .bind(seat as i32)
            .execute(&mut *tx)
            .await?;
        }
        tx.commit().await
    }

    pub async fn ranking(&self) -> Result<Vec<RankingEntry>> {
        sqlx::query_as(
            r#"SELECT u."Id" AS user_id, u."DisplayName" AS display_name, count(*) AS games,
                 count(*) FILTER (WHERE s."IsWinner") AS wins, sum(s."FinalScore")::bigint AS score_sum,
                 avg(s."FinalScore")::float8 AS average_score
               FROM "FinishedGameSeats" s JOIN "Users" u ON u."Id" = s."UserId"
               WHERE NOT s."IsBot"
               GROUP BY u."Id"
               ORDER BY wins DESC, average_score DESC, games DESC"#,
        )
        .fetch_all(&self.pool)
        .await
    }

    /// One page of an account's games, newest first. `before` is the id of the last game already shown.
    pub async fn matches(&self, user: Uuid, before: Option<&str>) -> Result<Vec<MatchView>> {
        #[derive(sqlx::FromRow)]
        struct Row {
            game_id: String,
            room_code: String,
            game_mode: String,
            ended_at: DateTime<Utc>,
            user_id: Option<Uuid>,
            nickname: String,
            team: String,
            final_score: i32,
            is_winner: bool,
            is_bot: bool,
        }
        let rows: Vec<Row> = sqlx::query_as(
            r#"SELECT g."GameId" AS game_id, g."RoomCode" AS room_code, g."GameMode" AS game_mode, g."EndedAt" AS ended_at,
                 s."UserId" AS user_id, s."Nickname" AS nickname, s."Team" AS team, s."FinalScore" AS final_score,
                 s."IsWinner" AS is_winner, s."IsBot" AS is_bot
               FROM (SELECT * FROM "FinishedGames" f
                     WHERE EXISTS (SELECT 1 FROM "FinishedGameSeats" m WHERE m."FinishedGameId" = f."Id" AND m."UserId" = $1)
                       AND ($2::text IS NULL OR (f."EndedAt", f."Id") <
                            (SELECT b."EndedAt", b."Id" FROM "FinishedGames" b WHERE b."GameId" = $2))
                     ORDER BY f."EndedAt" DESC, f."Id" DESC LIMIT $3) g
               JOIN "FinishedGameSeats" s ON s."FinishedGameId" = g."Id"
               ORDER BY g."EndedAt" DESC, g."Id" DESC, s."Seat""#,
        )
        .bind(user)
        .bind(before)
        .bind(MATCHES_PAGE)
        .fetch_all(&self.pool)
        .await?;

        let mut matches: Vec<MatchView> = Vec::new();
        for row in rows {
            if matches.last().is_none_or(|m| m.game_id != row.game_id) {
                matches.push(MatchView {
                    game_id: row.game_id,
                    room_code: row.room_code,
                    game_mode: row.game_mode,
                    ended_at: row.ended_at,
                    final_score: 0,
                    won: false,
                    team: String::new(),
                    seats: Vec::new(),
                });
            }
            let game = matches.last_mut().expect("just added");
            if row.user_id == Some(user) && game.team.is_empty() {
                game.final_score = row.final_score;
                game.won = row.is_winner;
                game.team = row.team.clone();
            }
            game.seats.push(MatchSeat {
                nickname: row.nickname,
                team: row.team,
                final_score: row.final_score,
                is_winner: row.is_winner,
                is_bot: row.is_bot,
            });
        }
        Ok(matches)
    }
}

async fn insert_passkey(tx: &mut sqlx::PgConnection, user: Uuid, passkey: &NewPasskey) -> Result<()> {
    let saved = sqlx::query(
        r#"INSERT INTO "PasskeyCredentials" AS p ("Id", "UserId", "CredentialId", "PublicKey", "SignCount", "AaGuid",
           "Transports", "CreatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, now())
           ON CONFLICT ("CredentialId") DO UPDATE SET "PublicKey" = $4, "SignCount" = $5,
             "AaGuid" = coalesce($6, p."AaGuid"), "Transports" = coalesce($7, p."Transports")
           WHERE p."UserId" = $2"#,
    )
    .bind(Uuid::new_v4())
    .bind(user)
    .bind(&passkey.credential_id)
    .bind(&passkey.public_key)
    .bind(passkey.sign_count)
    .bind(passkey.aaguid)
    .bind(&passkey.transports)
    .execute(tx)
    .await?;
    // Nothing written: the passkey belongs to another account.
    if saved.rows_affected() == 0 { Err(sqlx::Error::RowNotFound) } else { Ok(()) }
}
