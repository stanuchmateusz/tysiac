use std::sync::Arc;
use std::time::Duration;

use anyhow::Context;
use tysiac::auth::session::Sessions;
use tysiac::bot::Policy;
use tysiac::config::Config;
use tysiac::db::{Db, parse_connection_string};
use tysiac::discord_bot::Bot;
use tysiac::http::{App, router};
use tysiac::hub::{Hub, Services};
use tysiac::persist::TableStore;
use tysiac::replay::ReplayReader;
use tysiac::skins::Skins;
use tysiac::telemetry::TrajectoryLogger;

#[global_allocator]
static ALLOCATOR: mimalloc::MiMalloc = mimalloc::MiMalloc;

/// What `cargo run` uses for settings that are not set. Release builds have no such defaults.
const DEV_DATABASE: &str = "Host=localhost;Port=5432;Database=tysiac;Username=tysiac;Password=tysiac";
const DEV_ADMIN_TOKEN: &str = "dev-admin-token";

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let filter = tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into());
    tracing_subscriber::fmt().with_env_filter(filter).init();

    let config = Config::from_env();
    let dev = |value: &'static str| cfg!(debug_assertions).then_some(value);
    let database = config.get("DATABASE_URL").or(config.get("ConnectionStrings__Default")).or(dev(DEV_DATABASE));
    let database = database.context("ConnectionStrings__Default is required")?;
    let db = Db::connect(parse_connection_string(database)?).await.context("connecting to PostgreSQL")?;

    let logger =
        Arc::new(TrajectoryLogger::new(config.dir("GAME_LOG_DIR", "game-logs"), config.flag("GAME_LOG_ENABLED"))?);
    let http = reqwest::Client::builder().timeout(Duration::from_secs(15)).build()?;
    let hub = Hub::new(Services {
        db: Some(db.clone()),
        store: Some(TableStore::open(config.dir("GAME_STATE_DIR", "game-state"))?),
        replays: Some(Arc::new(ReplayReader::new(logger.dir(), logger.enabled()))),
        logger: Some(logger),
        policy: Policy::from_config(&config)?,
        admin_token: config.get("ADMIN_TOKEN").or(dev(DEV_ADMIN_TOKEN)).map(str::to_owned),
        ..Default::default()
    });

    match config.get("DISCORD_BOT_TOKEN") {
        Some(token) => {
            let guild = config.get("DISCORD_GUILD_ID").map(str::to_owned);
            tokio::spawn(Bot { token: token.to_owned(), guild, hub: hub.clone(), http: http.clone() }.run());
        }
        None => tracing::info!("DISCORD_BOT_TOKEN is not set, the Discord bot is off"),
    }

    let address = config.get("BIND_ADDR").unwrap_or("0.0.0.0:5224").to_owned();
    let app = Arc::new(App {
        hub: hub.clone(),
        db,
        sessions: Sessions::open(
            config.get("DATA_PROTECTION_DIR").map(std::path::Path::new),
            config.flag("AUTH_CROSS_SITE"),
        )?,
        ceremonies: Default::default(),
        skins: Skins::parse(config.get("SKIN_CODES").unwrap_or("")),
        http,
        config,
    });
    let listener = tokio::net::TcpListener::bind(&address).await.with_context(|| format!("listening on {address}"))?;
    tracing::info!(address, "Server is ready");

    // Games stay connected for hours, so do not wait for them: save what is queued and go.
    tokio::select! {
        served = axum::serve(listener, router(app)) => served?,
        _ = stop_signal() => tracing::info!("Stopping"),
    }
    hub.flush();
    Ok(())
}

async fn stop_signal() {
    use tokio::signal::unix::{SignalKind, signal};
    let mut terminate = signal(SignalKind::terminate()).expect("SIGTERM handler");
    tokio::select! {
        _ = terminate.recv() => {}
        _ = tokio::signal::ctrl_c() => {}
    }
}
