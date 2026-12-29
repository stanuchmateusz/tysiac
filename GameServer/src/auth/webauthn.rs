//! Passkeys (WebAuthn). Attestation is not requested, so it is not checked either: a passkey proves
//! only that the same authenticator came back.

use std::collections::HashMap;
use std::time::{Duration, Instant};

use axum::http::HeaderMap;
use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use ciborium::Value as Cbor;
use parking_lot::Mutex;
use ring::digest::{SHA256, digest};
use ring::signature::{self, RsaPublicKeyComponents, UnparsedPublicKey};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::config::Config;
use crate::db::NewPasskey;

const CEREMONY_TIME: Duration = Duration::from_secs(300);
const MAX_CEREMONIES: usize = 10_000;

const ES256: i64 = -7;
const EDDSA: i64 = -8;
const ES384: i64 = -35;
const RS256: i64 = -257;
/// What we ask authenticators for. Older passkeys may use more, see [`verify_signature`].
const OFFERED: [i64; 3] = [EDDSA, ES256, RS256];

const USER_PRESENT: u8 = 0x01;
const HAS_CREDENTIAL: u8 = 0x40;

type Checked<T> = Result<T, &'static str>;

const BAD_ANSWER: &str = "Nieprawidłowa odpowiedź klucza";

/// Which site a ceremony belongs to.
#[derive(Clone, Debug, PartialEq)]
pub struct Site {
    pub rp_id: String,
    pub rp_name: String,
    pub origins: Vec<String>,
}

pub fn effective_host(headers: &HeaderMap) -> Option<String> {
    let header = |name: &str| headers.get(name)?.to_str().ok().map(str::trim).filter(|v| !v.is_empty());
    let forwarded = header("x-forwarded-host").and_then(|v| v.split(',').next()).map(str::trim);
    let host = forwarded.filter(|v| !v.is_empty()).or_else(|| header("host"))?;
    Some(host.split(':').next().unwrap_or(host).to_owned())
}

/// The configured id counts only when the browser is on that domain. A passkey made for another
/// domain would be refused by the browser anyway.
pub fn resolve_rp_id(configured: Option<&str>, host: Option<&str>) -> String {
    let host = host.filter(|h| !h.trim().is_empty()).unwrap_or("localhost").to_lowercase();
    let Some(configured) = configured.map(str::to_lowercase).filter(|c| c != "localhost") else { return host };
    let internal = matches!(&*host, "localhost" | "127.0.0.1" | "backend");
    if internal || host == configured || host.ends_with(&format!(".{configured}")) { configured } else { host }
}

impl Site {
    pub fn of(config: &Config, headers: &HeaderMap) -> Site {
        let configured = config.get("WEBAUTHN_RP_ID");
        let host = effective_host(headers);
        let header = |name: &str| headers.get(name).and_then(|v| v.to_str().ok());

        let mut origins = config.list("WEBAUTHN_ORIGINS");
        origins.extend(header("origin").map(str::to_owned));
        if let Some(referer) = header("referer").and_then(|r| url::Url::parse(r).ok()) {
            origins.push(referer.origin().ascii_serialization());
        }
        for host in [host.as_deref(), configured].into_iter().flatten().filter(|h| *h != "localhost") {
            origins.extend(["https", "http"].map(|scheme| format!("{scheme}://{host}")));
        }
        if origins.is_empty() {
            origins = ["http", "https"].map(|scheme| format!("{scheme}://localhost:5173")).to_vec();
        }
        Site {
            rp_id: resolve_rp_id(configured, host.as_deref()),
            rp_name: config.get("WEBAUTHN_RP_NAME").unwrap_or("Tysiac").to_owned(),
            origins: origins.iter().map(|o| o.trim().trim_end_matches('/').to_lowercase()).collect(),
        }
    }
}

#[derive(Clone)]
pub struct Registration {
    pub user: Uuid,
    pub display_name: String,
    /// False when the passkey also creates the account.
    pub existing_user: bool,
}

struct Ceremony {
    started: Instant,
    challenge: String,
    site: Site,
    registration: Option<Registration>,
}

#[derive(Default)]
pub struct Ceremonies {
    pending: Mutex<HashMap<String, Ceremony>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Attestation {
    response: AttestationResponse,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AttestationResponse {
    attestation_object: String,
    #[serde(rename = "clientDataJSON")]
    client_data: String,
    #[serde(default)]
    transports: Option<Vec<String>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Assertion {
    raw_id: String,
    response: AssertionResponse,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AssertionResponse {
    authenticator_data: String,
    #[serde(rename = "clientDataJSON")]
    client_data: String,
    signature: String,
    #[serde(default)]
    user_handle: Option<String>,
}

fn decode(text: &str) -> Checked<Vec<u8>> {
    BASE64_URL_SAFE_NO_PAD.decode(text.trim_end_matches('=')).map_err(|_| BAD_ANSWER)
}

impl Ceremonies {
    fn begin(&self, site: Site, registration: Option<Registration>) -> (String, String) {
        let mut random = [0u8; 32];
        getrandom::fill(&mut random).expect("system randomness");
        let challenge = BASE64_URL_SAFE_NO_PAD.encode(random);
        let id = Uuid::new_v4().simple().to_string();
        let mut pending = self.pending.lock();
        pending.retain(|_, c| c.started.elapsed() < CEREMONY_TIME);
        if pending.len() >= MAX_CEREMONIES {
            pending.clear();
        }
        let ceremony = Ceremony { started: Instant::now(), challenge: challenge.clone(), site, registration };
        pending.insert(id.clone(), ceremony);
        (id, challenge)
    }

    fn take(&self, id: &str, registering: bool) -> Checked<Ceremony> {
        let ceremony = self.pending.lock().remove(id);
        ceremony
            .filter(|c| c.started.elapsed() < CEREMONY_TIME && c.registration.is_some() == registering)
            .ok_or("Ceremonia wygasła")
    }

    pub fn begin_registration(&self, site: Site, registration: Registration, known: &[Vec<u8>]) -> Value {
        let rp = json!({"id": site.rp_id, "name": site.rp_name});
        let user = json!({
            // Same bytes as Guid.ToByteArray(), which passkeys made by the .NET server carry.
            "id": BASE64_URL_SAFE_NO_PAD.encode(registration.user.to_bytes_le()),
            "name": registration.display_name,
            "displayName": registration.display_name,
        });
        let exclude: Vec<Value> =
            known.iter().map(|id| json!({"type": "public-key", "id": BASE64_URL_SAFE_NO_PAD.encode(id)})).collect();
        let (request_id, challenge) = self.begin(site, Some(registration));
        json!({"requestId": request_id, "options": {
            "rp": rp,
            "user": user,
            "challenge": challenge,
            "pubKeyCredParams": OFFERED.map(|alg| json!({"type": "public-key", "alg": alg})),
            "timeout": 60000,
            "attestation": "none",
            "authenticatorSelection": {
                "residentKey": "required", "requireResidentKey": true, "userVerification": "preferred"
            },
            "excludeCredentials": exclude,
        }})
    }

    pub fn finish_registration(&self, id: &str, answer: &Attestation) -> Checked<(Registration, NewPasskey)> {
        let ceremony = self.take(id, true)?;
        ceremony.check_client_data(&decode(&answer.response.client_data)?, "webauthn.create")?;

        let object = decode(&answer.response.attestation_object)?;
        let object: Cbor = ciborium::from_reader(&object[..]).map_err(|_| BAD_ANSWER)?;
        let auth_data = field(&object, |key| key.as_text() == Some("authData")).and_then(Cbor::as_bytes);
        let auth_data = auth_data.ok_or(BAD_ANSWER)?;
        let sign_count = ceremony.check_auth_data(auth_data)?;
        if auth_data[32] & HAS_CREDENTIAL == 0 {
            return Err(BAD_ANSWER);
        }
        let rest = &auth_data[37..];
        let (aaguid, rest) = rest.split_at_checked(16).ok_or(BAD_ANSWER)?;
        let (length, rest) = rest.split_at_checked(2).ok_or(BAD_ANSWER)?;
        let length = u16::from_be_bytes([length[0], length[1]]) as usize;
        let (credential_id, rest) = rest.split_at_checked(length).ok_or(BAD_ANSWER)?;
        let mut after_key = rest;
        let key: Cbor = ciborium::from_reader(&mut after_key).map_err(|_| BAD_ANSWER)?;
        if !number(&key, 3).is_some_and(|alg| OFFERED.contains(&alg)) {
            return Err("Nieobsługiwany rodzaj klucza");
        }
        let public_key = rest[..rest.len() - after_key.len()].to_vec();
        PublicKey::read(&public_key)?;

        let aaguid = Uuid::from_slice(aaguid).ok().filter(|id| !id.is_nil());
        let passkey = NewPasskey {
            credential_id: credential_id.to_vec(),
            public_key,
            sign_count,
            aaguid,
            transports: answer.response.transports.as_ref().map(|t| t.join(",")),
        };
        Ok((ceremony.registration.expect("checked by take"), passkey))
    }

    pub fn begin_login(&self, site: Site) -> Value {
        let rp_id = site.rp_id.clone();
        let (request_id, challenge) = self.begin(site, None);
        json!({"requestId": request_id, "options": {
            "challenge": challenge,
            "timeout": 60000,
            "rpId": rp_id,
            "allowCredentials": [],
            "userVerification": "preferred",
        }})
    }

    /// First half of a login: which passkey is it.
    pub fn credential_id(answer: &Assertion) -> Checked<Vec<u8>> {
        decode(&answer.raw_id)
    }

    /// Second half: does the answer fit the stored passkey. Returns its new signature counter.
    pub fn finish_login(
        &self,
        id: &str,
        answer: &Assertion,
        user: Uuid,
        public_key: &[u8],
        stored_count: i64,
    ) -> Checked<i64> {
        let ceremony = self.take(id, false)?;
        let client_data = decode(&answer.response.client_data)?;
        ceremony.check_client_data(&client_data, "webauthn.get")?;
        let auth_data = decode(&answer.response.authenticator_data)?;
        let count = ceremony.check_auth_data(&auth_data)?;
        if let Some(handle) = answer.response.user_handle.as_deref().filter(|h| !h.is_empty())
            && decode(handle)? != user.to_bytes_le()
        {
            return Err("Klucz należy do innego konta");
        }
        let mut signed = auth_data;
        signed.extend(digest(&SHA256, &client_data).as_ref());
        PublicKey::read(public_key)?.verify(&signed, &decode(&answer.response.signature)?)?;
        // A counter that does not grow means the passkey was copied. Zero means it does not count.
        if (count != 0 || stored_count != 0) && count <= stored_count {
            return Err("Błąd weryfikacji kryptograficznej klucza");
        }
        Ok(count)
    }
}

impl Ceremony {
    fn check_client_data(&self, raw: &[u8], kind: &str) -> Checked<()> {
        #[derive(Deserialize)]
        struct ClientData {
            #[serde(rename = "type")]
            kind: String,
            challenge: String,
            origin: String,
        }
        let data: ClientData = serde_json::from_slice(raw).map_err(|_| BAD_ANSWER)?;
        if data.kind != kind || data.challenge.trim_end_matches('=') != self.challenge {
            return Err(BAD_ANSWER);
        }
        let origin = data.origin.trim_end_matches('/').to_lowercase();
        if self.site.origins.contains(&origin) { Ok(()) } else { Err("Klucz utworzono dla innej strony") }
    }

    fn check_auth_data(&self, data: &[u8]) -> Checked<i64> {
        if data.len() < 37 || data[..32] != *digest(&SHA256, self.site.rp_id.as_bytes()).as_ref() {
            return Err("Klucz utworzono dla innej strony");
        }
        if data[32] & USER_PRESENT == 0 {
            return Err(BAD_ANSWER);
        }
        Ok(u32::from_be_bytes(data[33..37].try_into().expect("four bytes")) as i64)
    }
}

fn field(map: &Cbor, wanted: impl Fn(&Cbor) -> bool) -> Option<&Cbor> {
    map.as_map()?.iter().find(|(key, _)| wanted(key)).map(|(_, value)| value)
}

fn by_number(map: &Cbor, key: i64) -> Option<&Cbor> {
    field(map, |k| k.as_integer() == Some(key.into()))
}

fn number(map: &Cbor, key: i64) -> Option<i64> {
    by_number(map, key)?.as_integer()?.try_into().ok()
}

/// A public key in COSE form (RFC 9053).
enum PublicKey {
    Single(&'static dyn signature::VerificationAlgorithm, Vec<u8>),
    Rsa(&'static signature::RsaParameters, Vec<u8>, Vec<u8>),
}

impl PublicKey {
    fn read(raw: &[u8]) -> Checked<PublicKey> {
        let key: Cbor = ciborium::from_reader(raw).map_err(|_| BAD_ANSWER)?;
        let bytes = |label: i64| by_number(&key, label).and_then(Cbor::as_bytes).cloned().ok_or(BAD_ANSWER);
        let point = || -> Checked<Vec<u8>> { Ok([vec![4], bytes(-2)?, bytes(-3)?].concat()) };
        Ok(match number(&key, 3) {
            Some(ES256) => PublicKey::Single(&signature::ECDSA_P256_SHA256_ASN1, point()?),
            Some(ES384) => PublicKey::Single(&signature::ECDSA_P384_SHA384_ASN1, point()?),
            Some(EDDSA) => PublicKey::Single(&signature::ED25519, bytes(-2)?),
            Some(RS256) => PublicKey::Rsa(&signature::RSA_PKCS1_2048_8192_SHA256, bytes(-1)?, bytes(-2)?),
            Some(-37) => PublicKey::Rsa(&signature::RSA_PSS_2048_8192_SHA256, bytes(-1)?, bytes(-2)?),
            _ => return Err("Nieobsługiwany rodzaj klucza"),
        })
    }

    fn verify(&self, message: &[u8], signature: &[u8]) -> Checked<()> {
        match self {
            PublicKey::Single(algorithm, key) => UnparsedPublicKey::new(*algorithm, key).verify(message, signature),
            PublicKey::Rsa(parameters, n, e) => {
                RsaPublicKeyComponents { n, e }.verify(parameters, message, signature)
            }
        }
        .map_err(|_| "Błąd weryfikacji kryptograficznej klucza")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ring::signature::{EcdsaKeyPair, KeyPair};

    #[test]
    fn rp_id_follows_the_browser() {
        for (configured, host, expected) in [
            (None, None, "localhost"),
            (Some("localhost"), Some("tysiac.example.com"), "tysiac.example.com"),
            (Some("example.com"), Some("tysiac.example.com"), "example.com"),
            (Some("example.com"), Some("backend"), "example.com"),
            (Some("example.com"), Some("badexample.com"), "badexample.com"),
            (Some("example.com"), Some("other.org"), "other.org"),
        ] {
            assert_eq!(resolve_rp_id(configured, host), expected, "{configured:?} {host:?}");
        }
    }

    #[test]
    fn origins_come_from_the_request_and_settings() {
        let config = Config::from_pairs(&[("WEBAUTHN_ORIGINS", "https://a.example/, https://B.example")]);
        let mut headers = HeaderMap::new();
        headers.insert("host", "backend:5000".parse().unwrap());
        headers.insert("x-forwarded-host", "gra.example:443, proxy".parse().unwrap());
        headers.insert("origin", "https://gra.example".parse().unwrap());
        let site = Site::of(&config, &headers);
        assert_eq!((&*site.rp_id, &*site.rp_name), ("gra.example", "Tysiac"));
        for origin in ["https://a.example", "https://b.example", "https://gra.example"] {
            assert!(site.origins.iter().any(|o| o == origin), "{origin}");
        }
    }

    /// Acts like an authenticator with one ES256 passkey.
    struct Device {
        key: EcdsaKeyPair,
        rng: ring::rand::SystemRandom,
        count: u32,
    }

    impl Device {
        fn new() -> Device {
            let rng = ring::rand::SystemRandom::new();
            let algorithm = &signature::ECDSA_P256_SHA256_ASN1_SIGNING;
            let document = EcdsaKeyPair::generate_pkcs8(algorithm, &rng).unwrap();
            let key = EcdsaKeyPair::from_pkcs8(algorithm, document.as_ref(), &rng).unwrap();
            Device { key, rng, count: 0 }
        }

        fn auth_data(&mut self, rp_id: &str, flags: u8) -> Vec<u8> {
            self.count += 1;
            [digest(&SHA256, rp_id.as_bytes()).as_ref(), &[flags], &self.count.to_be_bytes()].concat()
        }

        fn client_data(kind: &str, options: &Value, origin: &str) -> String {
            json!({"type": kind, "challenge": options["options"]["challenge"], "origin": origin}).to_string()
        }

        fn register(&mut self, options: &Value, origin: &str) -> Attestation {
            let point = self.key.public_key().as_ref();
            let int = |n: i64| Cbor::Integer(n.into());
            let cose = Cbor::Map(vec![
                (int(1), int(2)),
                (int(3), int(ES256)),
                (int(-1), int(1)),
                (int(-2), Cbor::Bytes(point[1..33].to_vec())),
                (int(-3), Cbor::Bytes(point[33..].to_vec())),
            ]);
            let mut data = self.auth_data("gra.example", USER_PRESENT | HAS_CREDENTIAL);
            data.extend([7; 16]);
            data.extend(4u16.to_be_bytes());
            data.extend(b"cred");
            ciborium::into_writer(&cose, &mut data).unwrap();
            let mut object = Vec::new();
            let fields = [("fmt", Cbor::Text("none".into())), ("attStmt", Cbor::Map(vec![])), ("authData", Cbor::Bytes(data))];
            let fields = fields.map(|(k, v)| (Cbor::Text(k.into()), v)).to_vec();
            ciborium::into_writer(&Cbor::Map(fields), &mut object).unwrap();
            serde_json::from_value(json!({"response": {
                "attestationObject": BASE64_URL_SAFE_NO_PAD.encode(object),
                "clientDataJSON": BASE64_URL_SAFE_NO_PAD.encode(Self::client_data("webauthn.create", options, origin)),
                "transports": ["internal", "hybrid"],
            }}))
            .unwrap()
        }

        fn login(&mut self, options: &Value, user: Uuid) -> Assertion {
            let client_data = Self::client_data("webauthn.get", options, "https://gra.example");
            let data = self.auth_data("gra.example", USER_PRESENT);
            let signed = [&data[..], digest(&SHA256, client_data.as_bytes()).as_ref()].concat();
            let signature = self.key.sign(&self.rng, &signed).unwrap();
            serde_json::from_value(json!({"rawId": BASE64_URL_SAFE_NO_PAD.encode("cred"), "response": {
                "authenticatorData": BASE64_URL_SAFE_NO_PAD.encode(data),
                "clientDataJSON": BASE64_URL_SAFE_NO_PAD.encode(client_data),
                "signature": BASE64_URL_SAFE_NO_PAD.encode(signature),
                "userHandle": BASE64_URL_SAFE_NO_PAD.encode(user.to_bytes_le()),
            }}))
            .unwrap()
        }
    }

    fn site() -> Site {
        Site { rp_id: "gra.example".into(), rp_name: "T".into(), origins: vec!["https://gra.example".into()] }
    }

    #[test]
    fn a_passkey_registers_and_logs_in_once_per_ceremony() {
        let (ceremonies, mut device, user) = (Ceremonies::default(), Device::new(), Uuid::new_v4());
        let registration = Registration { user, display_name: "Ala".into(), existing_user: false };

        let options = ceremonies.begin_registration(site(), registration.clone(), &[]);
        let id = options["requestId"].as_str().unwrap();
        let answer = device.register(&options, "https://evil.example");
        assert!(ceremonies.finish_registration(id, &answer).is_err());

        let options = ceremonies.begin_registration(site(), registration, &[b"old".to_vec()]);
        let id = options["requestId"].as_str().unwrap();
        let answer = device.register(&options, "https://gra.example");
        let (registered, passkey) = ceremonies.finish_registration(id, &answer).unwrap();
        assert_eq!((registered.user, &*passkey.credential_id, passkey.sign_count), (user, &b"cred"[..], 2));
        assert_eq!(passkey.transports.as_deref(), Some("internal,hybrid"));
        assert_eq!(ceremonies.finish_registration(id, &answer).err(), Some("Ceremonia wygasła"));

        let options = ceremonies.begin_login(site());
        let id = options["requestId"].as_str().unwrap();
        let answer = device.login(&options, user);
        assert_eq!(Ceremonies::credential_id(&answer).unwrap(), b"cred");
        let login = |id: &str, answer: &Assertion, user, count| {
            ceremonies.finish_login(id, answer, user, &passkey.public_key, count)
        };
        assert_eq!(login(id, &answer, user, 2), Ok(3));
        assert!(login(id, &answer, user, 2).is_err(), "answers cannot be replayed");

        for (owner, count) in [(Uuid::new_v4(), 2), (user, 100)] {
            let options = ceremonies.begin_login(site());
            let answer = device.login(&options, user);
            assert!(login(options["requestId"].as_str().unwrap(), &answer, owner, count).is_err());
        }

        let options = ceremonies.begin_login(site());
        let mut answer = Device::new().login(&options, user);
        answer.response.user_handle = None;
        assert!(login(options["requestId"].as_str().unwrap(), &answer, user, 0).is_err(), "another device");
    }
}
