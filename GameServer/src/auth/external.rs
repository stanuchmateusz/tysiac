//! Signing in with Google and Discord.

use reqwest::Client;
use serde::Deserialize;
use uuid::Uuid;

use crate::config::Config;
use crate::db::{Db, NewUser, Result, User};
use crate::nickname;

/// A person as Google or Discord describes them.
#[derive(Debug, Clone, Default)]
pub struct Identity {
    pub id: String,
    pub name: Option<String>,
    pub email: Option<String>,
    pub avatar: Option<String>,
}

#[derive(Debug)]
pub enum Linked {
    User(User),
    /// This Google or Discord account belongs to another profile.
    Conflict,
    /// The logged in account no longer exists.
    NoAccount,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct GoogleRequest {
    code: Option<String>,
    redirect_uri: Option<String>,
    id_token: Option<String>,
    access_token: Option<String>,
}

#[derive(Deserialize)]
struct GoogleUser {
    sub: Option<String>,
    aud: Option<String>,
    email: Option<String>,
    name: Option<String>,
    picture: Option<String>,
}

#[derive(Deserialize)]
struct GoogleTokens {
    access_token: Option<String>,
    id_token: Option<String>,
}

#[derive(Deserialize)]
struct DiscordUser {
    id: Option<String>,
    username: Option<String>,
    avatar: Option<String>,
}

fn filled(value: &Option<String>) -> Option<&str> {
    value.as_deref().filter(|v| !v.trim().is_empty())
}

/// The body of a successful answer. Failures end up as "could not sign in", so only log them.
async fn fetch<T: serde::de::DeserializeOwned>(request: reqwest::RequestBuilder) -> Option<T> {
    let result = async { request.send().await?.error_for_status()?.json::<T>().await }.await;
    result.map_err(|error| tracing::warn!(error = %error.without_url(), "Sign-in provider refused")).ok()
}

pub async fn google_identity(http: &Client, config: &Config, request: &GoogleRequest) -> Option<Identity> {
    let client_id = config.get("GOOGLE_CLIENT_ID");
    if let Some(token) = filled(&request.id_token)
        && let Some(identity) = google_id_token(http, token, client_id).await
    {
        return Some(identity);
    }
    if let Some(token) = filled(&request.access_token)
        && let Some(identity) = google_access_token(http, token).await
    {
        return Some(identity);
    }
    let code = filled(&request.code)?;
    let redirect = filled(&request.redirect_uri).or(config.get("GOOGLE_REDIRECT_URI"))?;
    let form = [
        ("code", code),
        ("client_id", client_id?),
        ("client_secret", config.get("GOOGLE_CLIENT_SECRET")?),
        ("redirect_uri", redirect),
        ("grant_type", "authorization_code"),
    ];
    let tokens: GoogleTokens = fetch(http.post("https://oauth2.googleapis.com/token").form(&form)).await?;
    if let Some(token) = filled(&tokens.id_token)
        && let Some(identity) = google_id_token(http, token, client_id).await
    {
        return Some(identity);
    }
    google_access_token(http, filled(&tokens.access_token)?).await
}

async fn google_id_token(http: &Client, token: &str, client_id: Option<&str>) -> Option<Identity> {
    let request = http.get("https://oauth2.googleapis.com/tokeninfo").query(&[("id_token", token)]);
    let user: GoogleUser = fetch(request).await?;
    let for_us = client_id.is_none_or(|id| user.aud.as_deref() == Some(id));
    if for_us { google_user(user) } else { None }
}

async fn google_access_token(http: &Client, token: &str) -> Option<Identity> {
    google_user(fetch(http.get("https://www.googleapis.com/oauth2/v3/userinfo").bearer_auth(token)).await?)
}

fn google_user(user: GoogleUser) -> Option<Identity> {
    Some(Identity {
        id: filled(&user.sub)?.to_owned(),
        name: user.name,
        email: filled(&user.email).map(|e| e.trim().to_lowercase()),
        avatar: user.picture,
    })
}

pub async fn discord_identity(http: &Client, token: &str) -> Option<Identity> {
    if token.trim().is_empty() {
        return None;
    }
    let user: DiscordUser = fetch(http.get("https://discord.com/api/users/@me").bearer_auth(token)).await?;
    let id = filled(&user.id)?.to_owned();
    let avatar = filled(&user.avatar).map(|a| format!("https://cdn.discordapp.com/avatars/{id}/{a}.png"));
    Some(Identity { id, name: user.username, email: None, avatar })
}

/// Logs in with Discord, or links it to the account that is already logged in.
pub async fn link_discord(db: &Db, identity: Identity, current: Option<Uuid>) -> Result<Linked> {
    let existing = db.user_by_discord(&identity.id).await?;
    if let Some(current) = current {
        let Some(mut user) = db.user(current).await? else { return Ok(Linked::NoAccount) };
        match existing {
            Some(other) if other.id != user.id => return Ok(Linked::Conflict),
            Some(_) => {}
            None => {
                user.discord_user_id = Some(identity.id);
                user.avatar = user.avatar.filter(|a| !a.is_empty()).or(identity.avatar);
                db.save_user(&user).await?;
            }
        }
        return Ok(Linked::User(user));
    }
    if let Some(mut user) = existing {
        if identity.avatar.is_some() && user.avatar != identity.avatar {
            user.avatar = identity.avatar;
            db.save_user(&user).await?;
        }
        return Ok(Linked::User(user));
    }
    let user = NewUser {
        id: Uuid::new_v4(),
        display_name: nickname::from_external(identity.name.as_deref().unwrap_or("")),
        avatar: identity.avatar,
        discord_user_id: Some(identity.id),
        ..Default::default()
    };
    created(db, user).await
}

/// Logs in with Google, or links it to the account that is already logged in.
pub async fn link_google(db: &Db, identity: Identity, current: Option<Uuid>) -> Result<Linked> {
    let existing = db.user_by_google(&identity.id).await?;
    if let Some(current) = current {
        let Some(mut user) = db.user(current).await? else { return Ok(Linked::NoAccount) };
        match existing {
            Some(other) if other.id != user.id => return Ok(Linked::Conflict),
            Some(_) => {}
            None => {
                user.google_subject_id = Some(identity.id);
                user.avatar = user.avatar.filter(|a| !a.is_empty()).or(identity.avatar);
                if user.email.is_none() {
                    user.email = free_email(db, identity.email, user.id).await?;
                }
                db.save_user(&user).await?;
            }
        }
        return Ok(Linked::User(user));
    }
    if let Some(mut user) = existing {
        let before = (user.avatar.clone(), user.email.clone());
        user.avatar = identity.avatar.or(user.avatar);
        user.email = free_email(db, identity.email, user.id).await?.or(user.email);
        if before != (user.avatar.clone(), user.email.clone()) {
            db.save_user(&user).await?;
        }
        return Ok(Linked::User(user));
    }
    if let Some(email) = &identity.email
        && let Some(mut user) = db.user_by_email(email).await?
    {
        user.google_subject_id = Some(identity.id);
        user.avatar = user.avatar.filter(|a| !a.is_empty()).or(identity.avatar);
        db.save_user(&user).await?;
        return Ok(Linked::User(user));
    }

    let mail_name = identity.email.as_deref().and_then(|e| e.split('@').next());
    let base = nickname::from_external(identity.name.as_deref().or(mail_name).unwrap_or(""));
    let mut name = base.clone();
    let mut number = 1;
    while db.name_taken(&name, None).await? {
        number += 1;
        let suffix = number.to_string();
        name = base.chars().take(25 - suffix.len()).collect::<String>() + &suffix;
    }
    let user = NewUser {
        id: Uuid::new_v4(),
        display_name: name,
        email: identity.email,
        avatar: identity.avatar,
        google_subject_id: Some(identity.id),
        ..Default::default()
    };
    created(db, user).await
}

/// E-mails are unique, so one that another account has is left out.
async fn free_email(db: &Db, email: Option<String>, user: Uuid) -> Result<Option<String>> {
    let Some(email) = email else { return Ok(None) };
    let owner = db.user_by_email(&email).await?;
    Ok(owner.is_none_or(|o| o.id == user).then_some(email))
}

async fn created(db: &Db, mut user: NewUser) -> Result<Linked> {
    user.avatar = user.avatar.filter(|a| a.len() <= 256);
    db.add_user(&user, None).await?;
    Ok(db.user(user.id).await?.map_or(Linked::NoAccount, Linked::User))
}
