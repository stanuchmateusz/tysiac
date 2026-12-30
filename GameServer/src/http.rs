//! HTTP API and the WebSocket endpoint.

use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::Router;
use axum::body::Bytes;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{DefaultBodyLimit, FromRequest, FromRequestParts, Query, Request, State};
use axum::http::request::Parts;
use axum::http::{HeaderMap, HeaderName, HeaderValue, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Json, Response};
use axum::routing::{delete, get, post};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tower_http::cors::{AllowHeaders, AllowMethods, AllowOrigin, CorsLayer};
use uuid::Uuid;

use crate::auth::external::{self, GoogleRequest, Linked};
use crate::auth::password;
use crate::auth::session::{Session, Sessions};
use crate::auth::webauthn::{Assertion, Attestation, Ceremonies, Registration, Site, effective_host};
use crate::config::Config;
use crate::db::{self, Db, NewUser, User};
use crate::hub::{Connection, Hub};
use crate::nickname;
use crate::skins::Skins;

const MAX_BODY: usize = 256 * 1024;
const MAX_MESSAGE: usize = 64 * 1024;
/// How often the server lets clients know it is alive.
const HEARTBEAT: Duration = Duration::from_secs(15);
const SILENCE_LIMIT: Duration = Duration::from_secs(45);
const SEND_LIMIT: Duration = Duration::from_secs(10);

pub struct App {
    pub hub: Arc<Hub>,
    pub db: Db,
    pub config: Config,
    pub sessions: Sessions,
    pub ceremonies: Ceremonies,
    pub skins: Skins,
    pub http: reqwest::Client,
}

type Shared = State<Arc<App>>;
type Answer = Result<Response, ApiError>;

#[derive(Debug)]
pub struct ApiError(StatusCode, String);

fn refuse(status: StatusCode, error: &str) -> ApiError {
    ApiError(status, error.to_owned())
}

fn bad_request(error: &str) -> ApiError {
    refuse(StatusCode::BAD_REQUEST, error)
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({"error": self.1}))).into_response()
    }
}

impl From<sqlx::Error> for ApiError {
    fn from(error: sqlx::Error) -> Self {
        tracing::error!(%error, "Database error");
        refuse(StatusCode::INTERNAL_SERVER_ERROR, "Błąd serwera")
    }
}

/// JSON body. Accepts any content type and answers mistakes in the API's own format.
struct Body<T>(T);

impl<S: Send + Sync, T: serde::de::DeserializeOwned> FromRequest<S> for Body<T> {
    type Rejection = ApiError;

    async fn from_request(request: Request, state: &S) -> Result<Self, ApiError> {
        let bytes = Bytes::from_request(request, state).await.map_err(|_| bad_request("Nieprawidłowe żądanie"))?;
        serde_json::from_slice(&bytes).map(Body).map_err(|_| bad_request("Nieprawidłowe żądanie"))
    }
}

fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

fn session(app: &App, headers: &HeaderMap) -> Option<Session> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .find_map(|cookies| app.sessions.read(cookies, now()))
}

/// Who is logged in, if anyone.
struct Visitor(Option<Session>);

impl FromRequestParts<Arc<App>> for Visitor {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(parts: &mut Parts, app: &Arc<App>) -> Result<Self, Self::Rejection> {
        Ok(Visitor(session(app, &parts.headers)))
    }
}

impl Visitor {
    fn id(&self) -> Option<Uuid> {
        self.0.as_ref().map(|s| s.user)
    }
}

/// The logged in account. Everyone else gets 401.
struct Member(User);

impl FromRequestParts<Arc<App>> for Member {
    type Rejection = Response;

    async fn from_request_parts(parts: &mut Parts, app: &Arc<App>) -> Result<Self, Response> {
        let session = session(app, &parts.headers).ok_or_else(|| StatusCode::UNAUTHORIZED.into_response())?;
        match app.db.user(session.user).await {
            Ok(Some(user)) => Ok(Member(user)),
            Ok(None) => Err(StatusCode::UNAUTHORIZED.into_response()),
            Err(error) => Err(ApiError::from(error).into_response()),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Profile<'a> {
    id: Uuid,
    display_name: &'a str,
    email: Option<&'a str>,
    avatar: Option<&'a str>,
    discord_linked: bool,
    google_linked: bool,
    has_passkey: bool,
    has_password: bool,
}

fn profile(user: &User) -> Response {
    Json(Profile {
        id: user.id,
        display_name: &user.display_name,
        email: user.email.as_deref(),
        avatar: user.avatar.as_deref(),
        discord_linked: user.discord_user_id.is_some(),
        google_linked: user.google_subject_id.is_some(),
        has_passkey: user.has_passkey,
        has_password: user.password_hash.is_some(),
    })
    .into_response()
}

fn is_https(headers: &HeaderMap) -> bool {
    let proto = headers.get("x-forwarded-proto").and_then(|v| v.to_str().ok());
    proto.is_some_and(|p| p.split(',').next().is_some_and(|p| p.trim().eq_ignore_ascii_case("https")))
}

/// Discord serves Activities in a frame, from its own domain.
fn is_discord(headers: &HeaderMap) -> bool {
    let page = headers.get(header::ORIGIN).or(headers.get(header::REFERER)).and_then(|v| v.to_str().ok());
    let url = page.and_then(|page| url::Url::parse(page).ok());
    url.is_some_and(|url| url.host_str().is_some_and(|host| host.ends_with(".discordsays.com")))
}

/// The profile together with a fresh login cookie.
fn signed_in(app: &App, headers: &HeaderMap, user: &User) -> Response {
    let session = Session { user: user.id, discord_id: user.discord_user_id.clone(), issued: now() };
    let mut response = profile(user);
    response
        .headers_mut()
        .append(header::SET_COOKIE, app.sessions.cookie(&session, is_https(headers), is_discord(headers)));
    response
}

fn signed_out(body: Response) -> Response {
    let mut response = body;
    for cookie in Sessions::clear() {
        response.headers_mut().append(header::SET_COOKIE, cookie);
    }
    response
}

pub fn router(app: Arc<App>) -> Router {
    let origins: Vec<HeaderValue> = app.config.cors_origins().iter().filter_map(|o| o.parse().ok()).collect();
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_credentials(true)
        .allow_headers(AllowHeaders::mirror_request())
        .allow_methods(AllowMethods::mirror_request());

    let private = Router::new()
        .route("/api/auth/config", get(auth_config))
        .route("/api/auth/register/password", post(register_password))
        .route("/api/auth/login/password", post(login_password))
        .route("/api/auth/google", post(login_google))
        .route("/api/auth/discord", post(login_discord))
        .route("/api/auth/register/options", post(register_options))
        .route("/api/auth/register", post(register))
        .route("/api/auth/login/options", post(login_options))
        .route("/api/auth/login", post(login))
        .route("/api/auth/passkeys/options", post(passkey_options))
        .route("/api/auth/passkeys", post(add_passkey))
        .route("/api/auth/logout", post(logout))
        .route("/api/me", get(me).patch(update_me).delete(delete_me))
        .route("/api/me/password", post(set_password))
        .route("/api/me/matches", get(my_matches))
        .route("/api/me/avatar", delete(delete_avatar))
        .route("/api/ranking", get(ranking))
        .layer(middleware::from_fn_with_state(app.clone(), keep_private));

    Router::new()
        .merge(private)
        .route("/api/token", post(discord_token))
        .route("/api/GameData/skins", get(skins))
        .route("/api/GameData/skins/unlock", post(unlock_skin))
        .route("/api/GameData/skins/resolve", post(resolve_skins))
        .route("/health", get(|| async { "ok" }))
        .route("/gameHub", get(game_hub))
        .layer(DefaultBodyLimit::max(MAX_BODY))
        .layer(cors)
        .with_state(app)
}

/// Keeps answers out of caches and renews the cookie of people who keep coming back.
async fn keep_private(State(app): Shared, request: Request, next: Next) -> Response {
    let headers = request.headers();
    let (session, https, embedded) = (session(&app, headers), is_https(headers), is_discord(headers));
    let mut response = next.run(request).await;
    let headers = response.headers_mut();
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    if let Some(mut session) = session
        && Sessions::is_old(&session, now())
        && !headers.contains_key(header::SET_COOKIE)
    {
        session.issued = now();
        headers.append(header::SET_COOKIE, app.sessions.cookie(&session, https, embedded));
    }
    response
}

// --- accounts ---

async fn auth_config(State(app): Shared) -> Response {
    let (google, discord) = (app.config.get("GOOGLE_CLIENT_ID"), app.config.get("DISCORD_CLIENT_ID"));
    Json(json!({
        "googleClientId": google,
        "discordClientId": discord,
        "googleEnabled": google.is_some(),
        "discordEnabled": discord.is_some(),
    }))
    .into_response()
}

const MIN_PASSWORD: usize = 6;

fn is_password(password: &str) -> bool {
    !password.trim().is_empty() && password.chars().count() >= MIN_PASSWORD
}

fn clean_email(email: &str) -> Result<Option<String>, ()> {
    let email = email.trim().to_lowercase();
    match email.is_empty() {
        true => Ok(None),
        false if !email.contains('@') || email.chars().count() > 128 => Err(()),
        false => Ok(Some(email)),
    }
}

/// Password hashing is slow on purpose, so it runs where it does not hold up games.
async fn hash_password(password: String) -> Result<String, ApiError> {
    let hashed = tokio::task::spawn_blocking(move || password::hash(&password)).await;
    hashed.map_err(|_| refuse(StatusCode::INTERNAL_SERVER_ERROR, "Błąd serwera"))
}

async fn password_fits(password: String, hash: Option<String>) -> bool {
    let Some(hash) = hash else { return false };
    tokio::task::spawn_blocking(move || password::verify(&password, &hash)).await.unwrap_or(false)
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct RegisterPassword {
    display_name: String,
    password: String,
    email: Option<String>,
}

async fn register_password(
    State(app): Shared,
    visitor: Visitor,
    headers: HeaderMap,
    Body(request): Body<RegisterPassword>,
) -> Answer {
    if visitor.0.is_some() {
        return Err(refuse(StatusCode::CONFLICT, "already_signed_in"));
    }
    let name = request.display_name.trim();
    if !nickname::is_valid(name) {
        return Err(bad_request("Pseudonim musi mieć 3-25 znaków (dozwolone litery, cyfry, spacje, podkreślenia)"));
    }
    if !is_password(&request.password) {
        return Err(bad_request("Hasło musi mieć co najmniej 6 znaków"));
    }
    if app.db.name_taken(name, None).await? {
        return Err(refuse(StatusCode::CONFLICT, "Ten pseudonim jest już zajęty"));
    }
    let email = clean_email(request.email.as_deref().unwrap_or(""))
        .map_err(|()| bad_request("Nieprawidłowy format adresu e-mail"))?;
    let user = NewUser {
        id: Uuid::new_v4(),
        display_name: name.to_owned(),
        email,
        password_hash: Some(hash_password(request.password.clone()).await?),
        ..Default::default()
    };
    match app.db.add_user(&user, None).await {
        Err(error) if db::is_duplicate(&error) => {
            return Err(refuse(StatusCode::CONFLICT, "Ten adres e-mail jest już powiązany z kontem"));
        }
        added => added?,
    }
    let user = app.db.user(user.id).await?.ok_or(sqlx::Error::RowNotFound)?;
    Ok(signed_in(&app, &headers, &user))
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct LoginPassword {
    login: String,
    password: String,
}

async fn login_password(State(app): Shared, headers: HeaderMap, Body(request): Body<LoginPassword>) -> Answer {
    let login = request.login.trim();
    if login.is_empty() || request.password.trim().is_empty() {
        return Err(bad_request("Podaj login oraz hasło"));
    }
    let user = app.db.user_by_login(login).await?;
    let hash = user.as_ref().and_then(|u| u.password_hash.clone());
    match user {
        Some(user) if password_fits(request.password, hash).await => Ok(signed_in(&app, &headers, &user)),
        _ => Err(refuse(StatusCode::UNAUTHORIZED, "Nieprawidłowy login lub hasło")),
    }
}

async fn login_google(
    State(app): Shared,
    visitor: Visitor,
    headers: HeaderMap,
    Body(request): Body<GoogleRequest>,
) -> Answer {
    let unauthorized = |text| Err(refuse(StatusCode::UNAUTHORIZED, text));
    let Some(identity) = external::google_identity(&app.http, &app.config, &request).await else {
        return unauthorized("Nie udało się zweryfikować konta Google");
    };
    match external::link_google(&app.db, identity, visitor.id()).await? {
        Linked::User(user) => Ok(signed_in(&app, &headers, &user)),
        Linked::Conflict => Err(refuse(StatusCode::CONFLICT, "To konto Google jest już powiązane z innym profilem")),
        Linked::NoAccount => unauthorized("Nie udało się zweryfikować konta Google"),
    }
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct DiscordLogin {
    access_token: String,
}

async fn login_discord(
    State(app): Shared,
    visitor: Visitor,
    headers: HeaderMap,
    Body(request): Body<DiscordLogin>,
) -> Answer {
    let invalid = || refuse(StatusCode::UNAUTHORIZED, "discord_token_invalid");
    let identity = external::discord_identity(&app.http, &request.access_token).await.ok_or_else(invalid)?;
    match external::link_discord(&app.db, identity, visitor.id()).await? {
        Linked::User(user) => Ok(signed_in(&app, &headers, &user)),
        Linked::Conflict => Err(refuse(StatusCode::CONFLICT, "discord_already_linked")),
        Linked::NoAccount => Err(invalid()),
    }
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct RegisterOptions {
    display_name: String,
}

async fn register_options(
    State(app): Shared,
    visitor: Visitor,
    headers: HeaderMap,
    Body(request): Body<RegisterOptions>,
) -> Answer {
    if visitor.0.is_some() {
        return Err(refuse(StatusCode::CONFLICT, "already_signed_in"));
    }
    if !nickname::is_valid(&request.display_name) {
        return Err(bad_request("Nieprawidłowy pseudonim"));
    }
    let registration = Registration { user: Uuid::new_v4(), display_name: request.display_name, existing_user: false };
    let site = Site::of(&app.config, &headers);
    Ok(Json(app.ceremonies.begin_registration(site, registration, &[])).into_response())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RegisterAnswer {
    request_id: String,
    attestation: Attestation,
}

async fn finish_passkey(app: &App, answer: RegisterAnswer) -> Result<User, ApiError> {
    let (registration, passkey) =
        app.ceremonies.finish_registration(&answer.request_id, &answer.attestation).map_err(bad_request)?;
    let added = if registration.existing_user {
        app.db.add_passkey(registration.user, &passkey).await
    } else {
        let user = NewUser { id: registration.user, display_name: registration.display_name, ..Default::default() };
        app.db.add_user(&user, Some(&passkey)).await
    };
    match added {
        Err(sqlx::Error::RowNotFound) => return Err(bad_request("Ten klucz jest już przypisany do innego konta")),
        added => added?,
    }
    app.db.user(registration.user).await?.ok_or_else(|| bad_request("Brak konta"))
}

async fn register(State(app): Shared, headers: HeaderMap, Body(answer): Body<RegisterAnswer>) -> Answer {
    let user = finish_passkey(&app, answer).await?;
    Ok(signed_in(&app, &headers, &user))
}

async fn login_options(State(app): Shared, headers: HeaderMap) -> Response {
    Json(app.ceremonies.begin_login(Site::of(&app.config, &headers))).into_response()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LoginAnswer {
    request_id: String,
    assertion: Assertion,
}

async fn login(State(app): Shared, headers: HeaderMap, Body(answer): Body<LoginAnswer>) -> Answer {
    let credential = Ceremonies::credential_id(&answer.assertion).map_err(bad_request)?;
    let passkey = app.db.passkey(&credential).await?.ok_or_else(|| bad_request("Nieznany klucz"))?;
    let (user, key, count) = (passkey.user_id, &passkey.public_key, passkey.sign_count);
    let count =
        app.ceremonies.finish_login(&answer.request_id, &answer.assertion, user, key, count).map_err(bad_request)?;
    app.db.set_sign_count(passkey.id, count).await?;
    let user = app.db.user(user).await?.ok_or_else(|| bad_request("Brak konta"))?;
    Ok(signed_in(&app, &headers, &user))
}

async fn passkey_options(State(app): Shared, Member(user): Member, headers: HeaderMap) -> Answer {
    let known = app.db.passkey_ids(user.id).await?;
    let registration = Registration { user: user.id, display_name: user.display_name, existing_user: true };
    let site = Site::of(&app.config, &headers);
    Ok(Json(app.ceremonies.begin_registration(site, registration, &known)).into_response())
}

async fn add_passkey(State(app): Shared, Member(_): Member, Body(answer): Body<RegisterAnswer>) -> Answer {
    Ok(profile(&finish_passkey(&app, answer).await?))
}

async fn logout() -> Response {
    const CLEAR_SITE_DATA: HeaderName = HeaderName::from_static("clear-site-data");
    signed_out(([(CLEAR_SITE_DATA, "\"cache\"")], StatusCode::OK).into_response())
}

async fn me(Member(user): Member) -> Response {
    profile(&user)
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct UpdateProfile {
    display_name: Option<String>,
    email: Option<String>,
    avatar: Option<String>,
    clear_avatar: Option<bool>,
}

async fn update_me(
    State(app): Shared,
    Member(mut user): Member,
    headers: HeaderMap,
    Body(request): Body<UpdateProfile>,
) -> Answer {
    if let Some(name) = request.display_name.as_deref().map(str::trim).filter(|n| !n.is_empty())
        && name != user.display_name
    {
        if !nickname::is_valid(name) {
            return Err(bad_request("Nieprawidłowy pseudonim"));
        }
        if app.db.name_taken(name, Some(user.id)).await? {
            return Err(refuse(StatusCode::CONFLICT, "Pseudonim jest już zajęty"));
        }
        user.display_name = name.to_owned();
    }
    let bad_email = || bad_request("Nieprawidłowy lub zajęty adres e-mail");
    if let Some(email) = &request.email {
        user.email = clean_email(email).map_err(|()| bad_email())?;
    }
    if request.clear_avatar == Some(true) {
        user.avatar = None;
    } else if let Some(avatar) = &request.avatar {
        user.avatar = nickname::clean_avatar(Some(avatar));
    }
    match app.db.save_user(&user).await {
        Err(error) if db::is_duplicate(&error) => return Err(bad_email()),
        saved => saved?,
    }
    Ok(signed_in(&app, &headers, &user))
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct SetPassword {
    current_password: Option<String>,
    new_password: String,
}

async fn set_password(State(app): Shared, Member(mut user): Member, Body(request): Body<SetPassword>) -> Answer {
    if user.password_hash.is_some() {
        let current = request.current_password.unwrap_or_default();
        if !password_fits(current, user.password_hash.clone()).await {
            return Err(bad_request("Aktualne hasło jest nieprawidłowe"));
        }
    }
    if !is_password(&request.new_password) {
        return Err(bad_request("Nowe hasło musi mieć co najmniej 6 znaków"));
    }
    user.password_hash = Some(hash_password(request.new_password).await?);
    app.db.save_user(&user).await?;
    Ok(profile(&user))
}

#[derive(Deserialize)]
struct MatchesQuery {
    before: Option<String>,
}

async fn my_matches(State(app): Shared, Member(user): Member, Query(query): Query<MatchesQuery>) -> Answer {
    Ok(Json(app.db.matches(user.id, query.before.as_deref()).await?).into_response())
}

async fn delete_avatar(State(app): Shared, Member(mut user): Member) -> Answer {
    user.avatar = None;
    app.db.save_user(&user).await?;
    Ok(profile(&user))
}

async fn delete_me(State(app): Shared, Member(user): Member) -> Answer {
    app.db.delete_user(user.id).await?;
    Ok(signed_out(Json(json!({"success": true})).into_response()))
}

async fn ranking(State(app): Shared) -> Answer {
    Ok(Json(app.db.ranking().await?).into_response())
}

// --- Discord and card decks ---

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct DiscordCode {
    code: String,
    redirect_uri: Option<String>,
}

#[derive(Serialize, Deserialize)]
struct DiscordToken {
    access_token: String,
    #[serde(default)]
    expires_in: i64,
    #[serde(default)]
    token_type: String,
    #[serde(default)]
    scope: String,
}

/// Trades the code a Discord Activity got for an access token. Needs our secret, so the browser can't.
async fn discord_token(State(app): Shared, Body(request): Body<DiscordCode>) -> Answer {
    if request.code.trim().is_empty() {
        return Err(bad_request("missing_code"));
    }
    let (Some(id), Some(secret)) = (app.config.get("DISCORD_CLIENT_ID"), app.config.get("DISCORD_CLIENT_SECRET"))
    else {
        return Err(refuse(StatusCode::SERVICE_UNAVAILABLE, "discord_not_configured"));
    };
    let mut form = vec![
        ("client_id", id),
        ("client_secret", secret),
        ("grant_type", "authorization_code"),
        ("code", &request.code),
    ];
    let redirect = app.config.get("DISCORD_REDIRECT_URI").or(request.redirect_uri.as_deref());
    form.extend(redirect.filter(|uri| !uri.is_empty()).map(|uri| ("redirect_uri", uri)));

    let invalid = || refuse(StatusCode::BAD_GATEWAY, "discord_token_invalid");
    let sent = app.http.post("https://discord.com/api/oauth2/token").form(&form).send().await;
    let response = sent.map_err(|_| invalid())?;
    let status = response.status();
    let body = response.text().await.map_err(|_| invalid())?;
    if !status.is_success() {
        let status = StatusCode::from_u16(status.as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
        let error = json!({"error": "discord_token_exchange_failed", "details": body});
        return Ok((status, Json(error)).into_response());
    }
    let token: DiscordToken = serde_json::from_str(&body).map_err(|_| invalid())?;
    Ok(Json(token).into_response())
}

async fn skins(State(app): Shared) -> Json<Value> {
    let locked = app.skins.locked().map(|id| json!({"id": id, "locked": true}));
    let all: Vec<Value> = std::iter::once(json!({"id": "default", "locked": false})).chain(locked).collect();
    Json(json!({"skins": all}))
}

#[derive(Deserialize)]
struct SkinCode {
    code: Option<String>,
}

async fn unlock_skin(State(app): Shared, Body(request): Body<SkinCode>) -> Answer {
    match app.skins.unlock(request.code.as_deref().unwrap_or("")) {
        Some(id) => Ok(Json(json!({"skinId": id})).into_response()),
        None => Err(refuse(StatusCode::NOT_FOUND, "Invalid code")),
    }
}

#[derive(Deserialize)]
struct SkinCodes {
    codes: Option<Vec<Option<String>>>,
}

async fn resolve_skins(State(app): Shared, Body(request): Body<SkinCodes>) -> Json<Value> {
    let codes = request.codes.unwrap_or_default();
    let mut unlocked: Vec<&str> = codes.iter().flatten().filter_map(|code| app.skins.unlock(code)).collect();
    unlocked.sort();
    unlocked.dedup();
    Json(json!({"unlocked": unlocked}))
}

// --- realtime ---

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct HubQuery {
    user_id: Option<String>,
    /// The page only looks at a table, a replay or the admin panel.
    #[serde(default)]
    viewer: bool,
}

/// Browsers let any page open a WebSocket here with the player's cookie, so check where it comes from.
fn is_our_page(config: &Config, headers: &HeaderMap) -> bool {
    let Some(origin) = headers.get(header::ORIGIN) else { return true };
    let Ok(origin) = origin.to_str() else { return false };
    if config.cors_origins().iter().any(|o| o.eq_ignore_ascii_case(origin)) {
        return true;
    }
    let Some(host) = url::Url::parse(origin).ok().and_then(|url| url.host_str().map(str::to_owned)) else {
        return false;
    };
    is_discord(headers) || effective_host(headers).is_some_and(|h| h.eq_ignore_ascii_case(&host))
}

async fn game_hub(
    State(app): Shared,
    visitor: Visitor,
    headers: HeaderMap,
    Query(query): Query<HubQuery>,
    upgrade: WebSocketUpgrade,
) -> Response {
    if !is_our_page(&app.config, &headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let id = Uuid::new_v4().simple().to_string();
    // Whoever is recognised gets their seat back, taking it from the tab they play in. A viewer must not.
    let conn = match query.viewer {
        true => Connection { id, ..Default::default() },
        false => Connection {
            id,
            account: visitor.id(),
            discord_id: visitor.0.and_then(|s| s.discord_id),
            guest_id: query.user_id.filter(|id| !id.trim().is_empty() && id.len() <= 64),
        },
    };
    upgrade.max_message_size(MAX_MESSAGE).on_upgrade(move |socket| talk(app.hub.clone(), conn, socket))
}

async fn talk(hub: Arc<Hub>, conn: Connection, socket: WebSocket) {
    let (mut out, mut incoming) = socket.split();
    let mut inbox = hub.connect(&conn);
    let mut heartbeat = tokio::time::interval(HEARTBEAT);
    let mut last_seen = Instant::now();
    loop {
        let sending = tokio::select! {
            Some(message) = inbox.messages.recv() => {
                tokio::time::timeout(SEND_LIMIT, async {
                    out.feed(Message::Text(message)).await?;
                    // Several updates often wait together. Send them in one go.
                    while let Ok(message) = inbox.messages.try_recv() {
                        out.feed(Message::Text(message)).await?;
                    }
                    out.flush().await
                })
                .await
            }
            frame = incoming.next() => {
                last_seen = Instant::now();
                match frame {
                    Some(Ok(Message::Text(text))) => hub.handle(&conn, &text).await,
                    Some(Ok(Message::Close(_)) | Err(_)) | None => break,
                    Some(Ok(_)) => {}
                }
                continue;
            }
            _ = heartbeat.tick() => {
                if last_seen.elapsed() > SILENCE_LIMIT {
                    break;
                }
                // The ping makes the browser answer. The empty message is for the page, which can't see pings.
                tokio::time::timeout(SEND_LIMIT, async {
                    out.feed(Message::Ping(Bytes::new())).await?;
                    out.feed(Message::Text("{}".into())).await?;
                    out.flush().await
                })
                .await
            }
            _ = inbox.closed.notified() => break,
        };
        if !matches!(sending, Ok(Ok(()))) {
            break;
        }
    }
    hub.disconnect(&conn);
}
