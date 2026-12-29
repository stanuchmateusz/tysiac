//! What players may be called and which avatars they may show.

const FALLBACK: &str = "gracz";

fn allowed(c: char) -> bool {
    c.is_ascii_alphanumeric() || matches!(c, ' ' | '_') || "ąćęłńóśźżĄĆĘŁŃÓŚŹŻ".contains(c)
}

pub fn is_valid(nickname: &str) -> bool {
    (3..=25).contains(&nickname.chars().count()) && nickname.chars().all(allowed)
}

/// Makes a valid nickname out of a name from Discord or Google.
pub fn from_external(raw: &str) -> String {
    let cut = |text: &str| text.chars().take(25).collect::<String>().trim().to_owned();
    let cleaned: String = raw.chars().filter(|c| allowed(*c)).collect();
    let mut name = cut(cleaned.trim());
    if name.chars().count() < 3 {
        name.push_str(FALLBACK);
    }
    if is_valid(&name) { name } else { FALLBACK.into() }
}

/// An id of a built-in avatar or a web address. Anything else is dropped.
pub fn clean_avatar(avatar: Option<&str>) -> Option<String> {
    let avatar = avatar?.trim();
    let built_in = (1..=32).contains(&avatar.len())
        && avatar.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    let is_link = || {
        avatar.len() <= 256 && url::Url::parse(avatar).is_ok_and(|url| matches!(url.scheme(), "http" | "https"))
    };
    (built_in || is_link()).then(|| avatar.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nicknames() {
        assert!(is_valid("Żółta_Gęś 1") && is_valid("abc") && is_valid(&"ż".repeat(25)));
        assert!(!is_valid("ab") && !is_valid("a<b>c") && !is_valid(&"a".repeat(26)));
        assert_eq!(from_external("  J.J! "), "JJgracz");
        assert_eq!(from_external("🙂"), "gracz");
        assert_eq!(from_external(&"a".repeat(40)).len(), 25);
    }

    #[test]
    fn avatars() {
        assert_eq!(clean_avatar(Some(" cat-1 ")).as_deref(), Some("cat-1"));
        assert!(clean_avatar(Some("https://cdn.example.com/a.png")).is_some());
        for bad in ["", "javascript:alert(1)", "Cat", "../x"] {
            assert_eq!(clean_avatar(Some(bad)), None, "{bad}");
        }
    }
}
