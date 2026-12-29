//! Login cookie: the account id signed with the server's key. Nothing is stored on the server.

use std::path::Path;

use axum::http::HeaderValue;
use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use ring::hmac;
use uuid::Uuid;

const COOKIE: &str = "tysiac_auth";
const LIFETIME: i64 = 30 * 24 * 3600;

#[derive(Clone, Debug, PartialEq)]
pub struct Session {
    pub user: Uuid,
    pub discord_id: Option<String>,
    pub issued: i64,
}

pub struct Sessions {
    key: hmac::Key,
    /// The app runs in someone else's iframe (Discord), so the cookie has to be allowed there.
    cross_site: bool,
}

impl Sessions {
    /// Keeps the signing key in `dir`. Without one everybody is logged out by a restart.
    pub fn open(dir: Option<&Path>, cross_site: bool) -> std::io::Result<Sessions> {
        let mut key = [0u8; 32];
        getrandom::fill(&mut key).expect("system randomness");
        match dir {
            None => tracing::warn!("DATA_PROTECTION_DIR is not set: logins will not survive a restart"),
            Some(dir) => {
                std::fs::create_dir_all(dir)?;
                let path = dir.join("session.key");
                match std::fs::read(&path) {
                    Ok(saved) if saved.len() == key.len() => key.copy_from_slice(&saved),
                    Ok(_) => return Err(std::io::Error::other(format!("{} is damaged", path.display()))),
                    Err(error) if error.kind() == std::io::ErrorKind::NotFound => write_secret(&path, &key)?,
                    Err(error) => return Err(error),
                }
            }
        }
        Ok(Sessions { key: hmac::Key::new(hmac::HMAC_SHA256, &key), cross_site })
    }

    fn token(&self, session: &Session) -> String {
        let discord = session.discord_id.as_deref().unwrap_or("");
        let payload = format!("{}|{discord}|{}", session.user.simple(), session.issued);
        let payload = BASE64_URL_SAFE_NO_PAD.encode(payload);
        let mac = BASE64_URL_SAFE_NO_PAD.encode(hmac::sign(&self.key, payload.as_bytes()));
        format!("{payload}.{mac}")
    }

    /// Reads a `Cookie` header. A browser may send several cookies with our name; one valid is enough.
    pub fn read(&self, cookies: &str, now: i64) -> Option<Session> {
        cookies
            .split(';')
            .filter_map(|pair| pair.trim().strip_prefix(COOKIE)?.strip_prefix('='))
            .filter_map(|token| self.verify(token, now))
            .max_by_key(|session| session.issued)
    }

    fn verify(&self, token: &str, now: i64) -> Option<Session> {
        let (payload, mac) = token.split_once('.')?;
        hmac::verify(&self.key, payload.as_bytes(), &BASE64_URL_SAFE_NO_PAD.decode(mac).ok()?).ok()?;
        let payload = String::from_utf8(BASE64_URL_SAFE_NO_PAD.decode(payload).ok()?).ok()?;
        let mut parts = payload.split('|');
        let user = Uuid::parse_str(parts.next()?).ok()?;
        let discord_id = parts.next().filter(|id| !id.is_empty()).map(str::to_owned);
        let issued: i64 = parts.next()?.parse().ok()?;
        (now < issued + LIFETIME).then_some(Session { user, discord_id, issued })
    }

    /// Half way through its life a cookie gets replaced, so active players stay logged in.
    pub fn is_old(session: &Session, now: i64) -> bool {
        now > session.issued + LIFETIME / 2
    }

    /// `embedded`: the page runs in a frame on another site, as Discord Activities do.
    pub fn cookie(&self, session: &Session, https: bool, embedded: bool) -> HeaderValue {
        let scope = match (self.cross_site || embedded, https) {
            (true, _) => "; SameSite=None; Secure; Partitioned",
            (false, true) => "; SameSite=Lax; Secure",
            (false, false) => "; SameSite=Lax",
        };
        let token = self.token(session);
        let cookie = format!("{COOKIE}={token}; Path=/; Max-Age={LIFETIME}; HttpOnly{scope}");
        cookie.try_into().expect("base64 is a valid header")
    }

    /// Removes the cookie from every jar it may be in, whichever setting it was made with.
    pub fn clear() -> [HeaderValue; 3] {
        [
            "tysiac_auth=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
            "tysiac_auth=; Path=/; Max-Age=0; HttpOnly; SameSite=None; Secure",
            "tysiac_auth=; Path=/; Max-Age=0; HttpOnly; SameSite=None; Secure; Partitioned",
        ]
        .map(HeaderValue::from_static)
    }
}

fn write_secret(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(path)?.write_all(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_untouched_and_fresh_cookies_count() {
        let sessions = Sessions::open(None, false).unwrap();
        let session = Session { user: Uuid::new_v4(), discord_id: Some("123".into()), issued: 1000 };
        let embedded = sessions.cookie(&session, true, true);
        assert!(embedded.to_str().unwrap().contains("SameSite=None; Secure; Partitioned"));
        let cookie = sessions.cookie(&session, true, false);
        let cookie = cookie.to_str().unwrap();
        assert!(cookie.contains("HttpOnly") && cookie.contains("Secure"));
        let sent = format!("a=b; {}", cookie.split(';').next().unwrap());
        assert_eq!(sessions.read(&sent, 1001), Some(session.clone()));
        assert_eq!(sessions.read(&sent, 1000 + LIFETIME), None);
        assert!(Sessions::is_old(&session, 1001 + LIFETIME / 2));
        assert_eq!(sessions.read(&sent.replace("tysiac_auth=", "tysiac_auth=x"), 1001), None);
        assert_eq!(Sessions::open(None, false).unwrap().read(&sent, 1001), None);
    }

    #[test]
    fn the_key_survives_a_restart() {
        let dir = std::env::temp_dir().join(format!("tysiac-key-{}", Uuid::new_v4()));
        let session = Session { user: Uuid::new_v4(), discord_id: None, issued: 5 };
        let token = Sessions::open(Some(&dir), false).unwrap().token(&session);
        assert_eq!(Sessions::open(Some(&dir), true).unwrap().verify(&token, 6), Some(session));
        std::fs::remove_dir_all(dir).unwrap();
    }
}
