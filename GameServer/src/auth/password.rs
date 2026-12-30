//! Password hashes in the ASP.NET Identity format, so accounts made by the .NET server keep working.

use std::num::NonZeroU32;

use base64::Engine;
use base64::prelude::BASE64_STANDARD;
use ring::pbkdf2;

const ITERATIONS: u32 = 100_000;
const SALT: usize = 16;
const KEY: usize = 32;

/// Takes tens of milliseconds by design. Call it off the async threads.
pub fn hash(password: &str) -> String {
    let mut salt = [0u8; SALT];
    getrandom::fill(&mut salt).expect("system randomness");
    let mut key = [0u8; KEY];
    let rounds = NonZeroU32::new(ITERATIONS).expect("not zero");
    pbkdf2::derive(pbkdf2::PBKDF2_HMAC_SHA512, rounds, &salt, password.as_bytes(), &mut key);

    let mut out = vec![1u8];
    for value in [2, ITERATIONS, SALT as u32] {
        out.extend(value.to_be_bytes());
    }
    out.extend(salt);
    out.extend(key);
    BASE64_STANDARD.encode(out)
}

pub fn verify(password: &str, hash: &str) -> bool {
    check(password.as_bytes(), hash).unwrap_or(false)
}

fn check(password: &[u8], hash: &str) -> Option<bool> {
    let raw = BASE64_STANDARD.decode(hash).ok()?;
    let (version, rest) = raw.split_first()?;
    let (algorithm, rounds, salt, key) = match version {
        0 => {
            let (salt, key) = rest.split_at_checked(SALT)?;
            (pbkdf2::PBKDF2_HMAC_SHA1, 1000, salt, key)
        }
        1 => {
            let number = |at: usize| Some(u32::from_be_bytes(rest.get(at..at + 4)?.try_into().ok()?));
            let algorithm = match number(0)? {
                0 => pbkdf2::PBKDF2_HMAC_SHA1,
                1 => pbkdf2::PBKDF2_HMAC_SHA256,
                2 => pbkdf2::PBKDF2_HMAC_SHA512,
                _ => return None,
            };
            let (salt, key) = rest.get(12..)?.split_at_checked(number(8)? as usize)?;
            (algorithm, number(4)?, salt, key)
        }
        _ => return None,
    };
    if key.len() < 16 {
        return None;
    }
    Some(pbkdf2::verify(algorithm, NonZeroU32::new(rounds)?, salt, password, key).is_ok())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hashes_and_verifies() {
        let stored = hash("tajne-hasło");
        assert!(stored.len() <= 256);
        assert!(verify("tajne-hasło", &stored));
        assert!(!verify("tajne-haslo", &stored));
        assert_ne!(stored, hash("tajne-hasło"));
        assert!(!verify("x", "") && !verify("x", "AQ==") && !verify("x", "not base64"));
    }

    /// Made with Python's hashlib following the documented layout of ASP.NET Identity v3 and v2.
    #[test]
    fn reads_aspnet_identity_hashes() {
        assert!(verify("Password1!", include_str!("testdata/identity_v3.txt").trim()));
        assert!(verify("Password1!", include_str!("testdata/identity_v2.txt").trim()));
        assert!(!verify("password1!", include_str!("testdata/identity_v3.txt").trim()));
    }
}
