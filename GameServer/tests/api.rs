//! HTTP API against a real server and PostgreSQL. Every test gets its own database.
//!
//! Needs `TEST_DATABASE_URL`, a server where databases may be created:
//! `TEST_DATABASE_URL=postgres://tysiac:tysiac@localhost/tysiac cargo test`. Without it these tests do nothing.

use std::str::FromStr;
use std::sync::Arc;

use futures_util::{SinkExt, StreamExt};
use reqwest::{Client, Method, StatusCode};
use serde_json::{Value, json};
use sqlx::postgres::PgConnectOptions;
use sqlx::{ConnectOptions, Connection, Executor};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tysiac::auth::external::{Identity, Linked, link_discord, link_google};
use tysiac::auth::session::Sessions;
use tysiac::config::Config;
use tysiac::db::{Db, FinishedMatch, FinishedSeat, NewPasskey, NewUser};
use tysiac::http::{App, router};
use tysiac::hub::{Hub, Services};
use tysiac::skins::Skins;
use uuid::Uuid;

struct Server {
    db: Db,
    options: PgConnectOptions,
    address: String,
    /// Keeps cookies, like a browser.
    client: Client,
}

/// A new empty database, or None when there is nowhere to make one.
async fn database() -> Option<PgConnectOptions> {
    let Ok(url) = std::env::var("TEST_DATABASE_URL") else {
        eprintln!("TEST_DATABASE_URL is not set, skipping");
        return None;
    };
    let options = PgConnectOptions::from_str(&url).unwrap();
    let mut admin = options.connect().await.expect("PostgreSQL at TEST_DATABASE_URL");
    // Databases of earlier runs that nobody uses any more.
    let old: Vec<String> = sqlx::query_scalar(
        "SELECT datname FROM pg_database d WHERE datname LIKE 'tysiac_test_%'
         AND NOT EXISTS (SELECT 1 FROM pg_stat_activity a WHERE a.datname = d.datname)",
    )
    .fetch_all(&mut admin)
    .await
    .unwrap();
    let mine = format!("tysiac_test_{}_{}", std::process::id(), Uuid::new_v4().simple());
    for name in old.iter().filter(|name| !name.starts_with(&format!("tysiac_test_{}_", std::process::id()))) {
        let _ = admin.execute(&*format!("DROP DATABASE IF EXISTS {name}")).await;
    }
    admin.execute(&*format!("CREATE DATABASE {mine}")).await.unwrap();
    admin.close().await.unwrap();
    Some(options.database(&mine))
}

async fn server() -> Option<Server> {
    let options = database().await?;
    let db = Db::connect(options.clone()).await.unwrap();
    let app = App {
        hub: Hub::new(Services { db: Some(db.clone()), ..Default::default() }),
        db: db.clone(),
        config: Config::from_pairs(&[("GOOGLE_CLIENT_ID", "g-id")]),
        sessions: Sessions::open(None, false).unwrap(),
        ceremonies: Default::default(),
        skins: Skins::parse("cats:KOT123"),
        http: Client::new(),
    };
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap().to_string();
    tokio::spawn(async move { axum::serve(listener, router(Arc::new(app))).await });
    Some(Server { db, options, address, client: browser() })
}

fn browser() -> Client {
    Client::builder().no_proxy().cookie_store(true).build().unwrap()
}

impl Server {
    async fn call(&self, method: Method, path: &str, body: Value) -> (StatusCode, Value) {
        self.call_as(&self.client, method, path, body).await
    }

    async fn call_as(&self, client: &Client, method: Method, path: &str, body: Value) -> (StatusCode, Value) {
        let request = client.request(method, format!("http://{}{path}", self.address)).json(&body);
        let response = request.send().await.unwrap();
        let status = response.status();
        (status, serde_json::from_str(&response.text().await.unwrap()).unwrap_or(Value::Null))
    }

    async fn post(&self, path: &str, body: Value) -> (StatusCode, Value) {
        self.call(Method::POST, path, body).await
    }

    async fn get(&self, path: &str) -> (StatusCode, Value) {
        self.call(Method::GET, path, Value::Null).await
    }
}

macro_rules! server {
    () => {
        match server().await {
            Some(server) => server,
            None => return,
        }
    };
}

fn error(status: u16, text: &str) -> (StatusCode, Value) {
    (StatusCode::from_u16(status).unwrap(), json!({"error": text}))
}

#[tokio::test]
async fn migrations_continue_where_the_old_server_stopped() {
    let Some(options) = database().await else { return };
    let mut old = options.connect().await.unwrap();
    // A database the .NET server made before passwords were added.
    old.execute(
        r#"CREATE TABLE "__EFMigrationsHistory" ("MigrationId" varchar(150) NOT NULL PRIMARY KEY,
           "ProductVersion" varchar(32) NOT NULL);
           INSERT INTO "__EFMigrationsHistory" VALUES ('20261002190000_InitialAccounts', '10.0.0');"#,
    )
    .await
    .unwrap();
    old.execute(include_str!("../src/migrations/1_accounts.sql")).await.unwrap();
    old.execute(r#"INSERT INTO "Users" VALUES (gen_random_uuid(), 'Ala', NULL, 'd1', now())"#).await.unwrap();

    // Two servers starting together, and one more later.
    let (a, b) = tokio::join!(Db::connect(options.clone()), Db::connect(options.clone()));
    a.unwrap();
    b.unwrap();
    let db = Db::connect(options).await.unwrap();
    let user = db.user_by_login("ALA").await.unwrap().unwrap();
    assert_eq!((user.discord_user_id.as_deref(), user.email), (Some("d1"), None));
    let applied: i64 =
        sqlx::query_scalar(r#"SELECT count(*) FROM "__EFMigrationsHistory""#).fetch_one(&mut old).await.unwrap();
    assert_eq!(applied, 2);
}

#[tokio::test]
async fn an_account_from_registration_to_removal() {
    let server = server!();
    assert_eq!(server.get("/api/me").await.0, 401);
    let register =
        |name: &str, password: &str, email: &str| json!({"displayName": name, "password": password, "email": email});
    let path = "/api/auth/register/password";
    assert_eq!(server.post(path, register("a!", "tajne1", "")).await.0, 400);
    assert_eq!(
        server.post(path, register("Ala", "krót", "")).await,
        error(400, "Hasło musi mieć co najmniej 6 znaków")
    );
    assert_eq!(
        server.post(path, register("Ala", "tajne1", "x")).await,
        error(400, "Nieprawidłowy format adresu e-mail")
    );
    let (status, profile) = server.post(path, register(" Ala ", "tajne1", "Ala@Example.com")).await;
    assert_eq!(
        (status, &profile["displayName"], &profile["email"]),
        (StatusCode::OK, &json!("Ala"), &json!("ala@example.com"))
    );
    assert_eq!((&profile["hasPassword"], &profile["hasPasskey"]), (&json!(true), &json!(false)));
    assert_eq!(server.get("/api/me").await, (StatusCode::OK, profile.clone()));
    assert_eq!(server.post(path, register("Ola", "tajne1", "")).await, error(409, "already_signed_in"));

    let other = browser();
    let post = |body| server.call_as(&other, Method::POST, path, body);
    assert_eq!(post(register("ALA", "tajne1", "")).await, error(409, "Ten pseudonim jest już zajęty"));
    let taken = error(409, "Ten adres e-mail jest już powiązany z kontem");
    assert_eq!(post(register("Ola", "tajne1", "ala@example.com")).await, taken);
    assert_eq!(post(register("Ola", "tajne1", "")).await.0, 200);

    let patch = |body| server.call(Method::PATCH, "/api/me", body);
    assert_eq!(patch(json!({"displayName": "oLa"})).await, error(409, "Pseudonim jest już zajęty"));
    let (_, changed) = patch(json!({"displayName": "ALA", "avatar": "cat", "email": ""})).await;
    assert_eq!(
        (&changed["displayName"], &changed["avatar"], &changed["email"]),
        (&json!("ALA"), &json!("cat"), &Value::Null)
    );
    assert_eq!(server.call(Method::DELETE, "/api/me/avatar", Value::Null).await.1["avatar"], Value::Null);

    let passwords = |current: &str, new: &str| json!({"currentPassword": current, "newPassword": new});
    let wrong = error(400, "Aktualne hasło jest nieprawidłowe");
    assert_eq!(server.post("/api/me/password", passwords("nie", "nowe-haslo")).await, wrong);
    assert_eq!(server.post("/api/me/password", passwords("tajne1", "nowe-haslo")).await.0, 200);
    assert_eq!(server.post("/api/auth/logout", Value::Null).await.0, 200);
    assert_eq!(server.get("/api/me").await.0, 401);

    let login = |login: &str, password: &str| json!({"login": login, "password": password});
    let refused = error(401, "Nieprawidłowy login lub hasło");
    assert_eq!(server.post("/api/auth/login/password", login("ala", "tajne1")).await, refused);
    assert_eq!(server.post("/api/auth/login/password", login("nikt", "tajne1")).await, refused);
    assert_eq!(server.post("/api/auth/login/password", login("ala", "nowe-haslo")).await.0, 200);
    assert_eq!(server.call(Method::DELETE, "/api/me", Value::Null).await, (StatusCode::OK, json!({"success": true})));
    assert_eq!(server.get("/api/me").await.0, 401);
}

#[tokio::test]
async fn small_endpoints() {
    let server = server!();
    let config =
        json!({"googleClientId": "g-id", "discordClientId": null, "googleEnabled": true, "discordEnabled": false});
    assert_eq!(server.get("/api/auth/config").await.1, config);
    let skins = json!({"skins": [{"id": "default", "locked": false}, {"id": "cats", "locked": true}]});
    assert_eq!(server.get("/api/GameData/skins").await.1, skins);
    assert_eq!(server.post("/api/GameData/skins/unlock", json!({"code": "kot123"})).await.1, json!({"skinId": "cats"}));
    assert_eq!(server.post("/api/GameData/skins/unlock", json!({"code": "x"})).await, error(404, "Invalid code"));
    let codes = json!({"codes": ["KOT123", "x", null]});
    assert_eq!(server.post("/api/GameData/skins/resolve", codes).await.1, json!({"unlocked": ["cats"]}));
    assert_eq!(server.post("/api/token", json!({"code": ""})).await, error(400, "missing_code"));
    assert_eq!(server.post("/api/token", json!({"code": "x"})).await, error(503, "discord_not_configured"));
    let (status, options) = server.post("/api/auth/register/options", json!({"displayName": "Ala"})).await;
    assert_eq!((status, &options["options"]["rp"]["id"]), (StatusCode::OK, &json!("127.0.0.1")));
    assert_eq!(server.post("/api/auth/login/options", json!({})).await.1["options"]["allowCredentials"], json!([]));
    assert_eq!(server.post("/api/auth/passkeys/options", json!({})).await.0, 401);

    let request = |origin: &str| {
        server.client.get(format!("http://{}/api/ranking", server.address)).header("Origin", origin).send()
    };
    let allowed = request("http://localhost:5173").await.unwrap();
    assert_eq!(allowed.headers()["access-control-allow-origin"], "http://localhost:5173");
    assert_eq!(allowed.headers()["cache-control"], "no-store");
    assert!(!request("https://evil.example").await.unwrap().headers().contains_key("access-control-allow-origin"));
}

#[tokio::test]
async fn ranking_and_history() {
    let server = server!();
    let (_, me) = server.post("/api/auth/register/password", json!({"displayName": "Ala", "password": "tajne1"})).await;
    let id = me["id"].as_str().unwrap();
    let seat = |player_id: &str, nickname: &str, team, final_score, is_bot| FinishedSeat {
        player_id: player_id.into(),
        nickname: nickname.into(),
        team,
        final_score,
        is_winner: final_score >= 1000,
        is_bot,
    };
    let game = |game_id: &str, score| FinishedMatch {
        game_id: game_id.into(),
        room_code: "ABCD".into(),
        game_mode: "Standard",
        seats: vec![
            seat(id, "Ala", "Team1", score, false),
            seat(&Uuid::new_v4().to_string(), "Gosc", "Team2", 100, false),
            seat(&Uuid::new_v4().to_string(), "BOT Ewa", "Team3", -50, true),
        ],
    };
    for (name, score) in [("g1", 1000), ("g1", 1000), ("g2", 300)] {
        server.db.record_match(&game(name, score)).await.unwrap();
    }
    let ranking = server.get("/api/ranking").await.1;
    let expected = json!([{
        "userId": id, "displayName": "Ala", "games": 2, "wins": 1, "scoreSum": 1300, "averageScore": 650.0
    }]);
    assert_eq!(ranking, expected);

    let matches = server.get("/api/me/matches").await.1;
    let ids: Vec<&Value> = matches.as_array().unwrap().iter().map(|m| &m["gameId"]).collect();
    assert_eq!(ids, ["g2", "g1"]);
    assert_eq!(
        (&matches[1]["won"], &matches[1]["finalScore"], &matches[1]["team"]),
        (&json!(true), &json!(1000), &json!("Team1"))
    );
    let names: Vec<&Value> = matches[1]["seats"].as_array().unwrap().iter().map(|s| &s["nickname"]).collect();
    assert_eq!(names, ["Ala", "Gosc", "BOT Ewa"]);

    // Older games come in pages, without gaps or repeats, even when they ended at the same moment.
    for n in 3..=23 {
        server.db.record_match(&game(&format!("g{n}"), 300)).await.unwrap();
    }
    let mut raw = server.options.connect().await.unwrap();
    raw.execute(r#"UPDATE "FinishedGames" SET "EndedAt" = now() WHERE "GameId" IN ('g12', 'g13', 'g14', 'g15')"#)
        .await
        .unwrap();
    let (mut seen, mut sizes, mut path) = (Vec::new(), Vec::new(), "/api/me/matches".to_owned());
    loop {
        let page = server.get(&path).await.1;
        let page = page.as_array().unwrap();
        sizes.push(page.len());
        let Some(last) = page.last() else { break };
        assert!(page.iter().all(|m| m["seats"].as_array().unwrap().len() == 3));
        path = format!("/api/me/matches?before={}", last["gameId"].as_str().unwrap());
        seen.extend(page.iter().map(|m| m["gameId"].as_str().unwrap().to_owned()));
    }
    assert_eq!(sizes, [10, 10, 3, 0]);
    assert_eq!(seen.last().unwrap(), "g1");
    seen.sort();
    seen.dedup();
    assert_eq!(seen.len(), 23);
    assert_eq!(server.get("/api/me/matches?before=unknown").await.1, json!([]));

    // The game stays when the account goes.
    server.call(Method::DELETE, "/api/me", Value::Null).await;
    assert_eq!(server.get("/api/ranking").await.1, json!([]));
    let seats: i64 =
        sqlx::query_scalar(r#"SELECT count(*) FROM "FinishedGameSeats""#).fetch_one(&mut raw).await.unwrap();
    assert_eq!(seats, 69);
}

fn user(linked: Linked) -> tysiac::db::User {
    match linked {
        Linked::User(user) => user,
        other => panic!("{other:?}"),
    }
}

#[tokio::test]
async fn google_and_discord_accounts() {
    let server = server!();
    let db = &server.db;
    let person = |id: &str, name: &str, email: Option<&str>, avatar: Option<&str>| Identity {
        id: id.into(),
        name: Some(name.into()),
        email: email.map(Into::into),
        avatar: avatar.map(Into::into),
    };
    let first = user(link_discord(db, person("d1", "J.J", None, Some("https://a/1.png")), None).await.unwrap());
    assert_eq!((&*first.display_name, first.discord_user_id.as_deref()), ("JJgracz", Some("d1")));
    let again = user(link_discord(db, person("d1", "Inny", None, Some("https://a/2.png")), None).await.unwrap());
    assert_eq!((again.id, again.avatar.as_deref()), (first.id, Some("https://a/2.png")));

    let google = user(link_google(db, person("g1", "JJgracz", Some("j@x.pl"), None), None).await.unwrap());
    assert_eq!((&*google.display_name, google.email.as_deref()), ("JJgracz2", Some("j@x.pl")));
    let conflict = link_google(db, person("g1", "x", None, None), Some(first.id)).await.unwrap();
    assert!(matches!(conflict, Linked::Conflict));
    let missing = link_google(db, person("g9", "x", None, None), Some(Uuid::new_v4())).await.unwrap();
    assert!(matches!(missing, Linked::NoAccount));
    // An e-mail someone else has is not taken over.
    let linked = user(link_google(db, person("g2", "x", Some("j@x.pl"), None), Some(first.id)).await.unwrap());
    assert_eq!((linked.google_subject_id.as_deref(), linked.email), (Some("g2"), None));

    let local =
        NewUser { id: Uuid::new_v4(), display_name: "Ewa".into(), email: Some("e@x.pl".into()), ..Default::default() };
    db.add_user(&local, None).await.unwrap();
    assert_eq!(user(link_google(db, person("g3", "E", Some("e@x.pl"), None), None).await.unwrap()).id, local.id);
}

#[tokio::test]
async fn passkeys_belong_to_one_account() {
    let server = server!();
    let db = &server.db;
    let new_user = |name: &str| NewUser { id: Uuid::new_v4(), display_name: name.into(), ..Default::default() };
    let mut key = NewPasskey {
        credential_id: b"cred".to_vec(),
        public_key: b"key".to_vec(),
        sign_count: 1,
        aaguid: None,
        transports: Some("usb".into()),
    };
    let (ala, ola) = (new_user("Ala"), new_user("Ola"));
    db.add_user(&ala, Some(&key)).await.unwrap();
    assert!(db.user(ala.id).await.unwrap().unwrap().has_passkey);
    assert!(db.add_user(&ola, Some(&key)).await.is_err());
    assert!(db.user(ola.id).await.unwrap().is_none(), "no account without its passkey");
    key.public_key = b"new".to_vec();
    db.add_passkey(ala.id, &key).await.unwrap();
    let saved = db.passkey(b"cred").await.unwrap().unwrap();
    assert_eq!((saved.user_id, &*saved.public_key), (ala.id, &b"new"[..]));
    assert_eq!(db.passkey_ids(ala.id).await.unwrap(), [b"cred"]);
}

#[tokio::test]
async fn realtime_over_a_websocket() {
    let server = server!();
    let register = server.client.post(format!("http://{}/api/auth/register/password", server.address));
    let response = register.json(&json!({"displayName": "Ala", "password": "tajne1"})).send().await.unwrap();
    let cookie = response.headers()["set-cookie"].to_str().unwrap().split(';').next().unwrap().to_owned();
    let account = response.json::<Value>().await.unwrap()["id"].clone();

    let request_as = |who: &str, origin: &str| {
        let mut request = format!("ws://{}/gameHub?{who}", server.address).into_client_request().unwrap();
        request.headers_mut().insert("Origin", origin.parse().unwrap());
        request.headers_mut().insert("Cookie", cookie.parse().unwrap());
        request
    };
    let request = |origin: &str| request_as("userId=guest-1", origin);
    assert!(tokio_tungstenite::connect_async(request("https://evil.example")).await.is_err());

    let (mut socket, _) = tokio_tungstenite::connect_async(request("http://localhost:5173")).await.unwrap();
    socket.send(r#"{"i":1,"m":"CreateRoom","a":["Alicja",true,null,null]}"#.into()).await.unwrap();
    let mut code = Value::Null;
    loop {
        let text = socket.next().await.unwrap().unwrap().into_text().unwrap_or_default();
        let message: Value = serde_json::from_str(&text).unwrap_or_default();
        match (message["e"].as_str(), message["i"].as_u64()) {
            (Some("RoomCreated"), _) => {
                code = message["a"][0].clone();
                socket.send(json!({"i": 2, "m": "GetLobbyContext", "a": [code]}).to_string().into()).await.unwrap();
            }
            (Some("LobbyUpdate"), _) => {
                // The account's id wins over the one from the address.
                assert_eq!(message["a"][0]["host"]["id"], account);
                break;
            }
            (_, Some(1)) => assert_eq!(message, json!({"i": 1})),
            _ => {}
        }
    }
    assert!(code.is_string());
    // Playing under a new name renames the account.
    assert_eq!(server.get("/api/me").await.1["displayName"], "Alicja");

    // Watching from another tab of the same browser leaves the player in their seat.
    let calls = [json!({"i": 3, "m": "AddBots", "a": [code]}), json!({"i": 4, "m": "StartRoom", "a": [code]})];
    socket.send(json!({"i": 9, "m": "JoinTeam", "a": [code, true]}).to_string().into()).await.unwrap();
    for call in calls {
        socket.send(call.to_string().into()).await.unwrap();
    }
    wait_for(&mut socket, |m| m["i"] == 4).await;
    let viewer = request_as("viewer=true&userId=guest-1", "http://localhost:5173");
    let (mut viewer, _) = tokio_tungstenite::connect_async(viewer).await.unwrap();
    viewer.send(json!({"i": 1, "m": "WatchGame", "a": [code]}).to_string().into()).await.unwrap();
    let first = wait_for(&mut viewer, |m| m["e"].is_string() || m["i"] == 1).await;
    assert_eq!(first["e"], "PublicSpectatorUpdate", "{first}");
    socket.send(json!({"i": 5, "m": "PassBid", "a": [code]}).to_string().into()).await.unwrap();
    let passed = wait_for(&mut socket, |m| m["i"] == 5).await;
    assert_eq!(passed, json!({"i": 5}));

    // The same player in a new tab does get the seat.
    let (mut again, _) = tokio_tungstenite::connect_async(request("http://localhost:5173")).await.unwrap();
    assert_eq!(wait_for(&mut again, |m| m["e"].is_string()).await["e"], "ReconnectState");
}

async fn wait_for<S>(socket: &mut S, wanted: impl Fn(&Value) -> bool) -> Value
where
    S: futures_util::Stream<Item = Result<Message, tokio_tungstenite::tungstenite::Error>> + Unpin,
{
    loop {
        let text = socket.next().await.unwrap().unwrap().into_text().unwrap_or_default();
        let message: Value = serde_json::from_str(&text).unwrap_or_default();
        if wanted(&message) {
            return message;
        }
    }
}
