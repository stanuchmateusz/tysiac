//! Card decks that stay hidden until a player types their code (`SKIN_CODES=skinId:code,...`).

use std::collections::BTreeMap;

#[derive(Default)]
pub struct Skins {
    /// Deck id to code.
    codes: BTreeMap<String, String>,
}

impl Skins {
    pub fn parse(raw: &str) -> Skins {
        let pairs = raw.split(',').filter_map(|part| part.split_once(':'));
        let codes = pairs
            .map(|(id, code)| (id.trim().to_owned(), code.trim().to_owned()))
            .filter(|(id, code)| !id.is_empty() && !code.is_empty() && !id.eq_ignore_ascii_case("default"))
            .collect();
        Skins { codes }
    }

    pub fn locked(&self) -> impl Iterator<Item = &str> {
        self.codes.keys().map(String::as_str)
    }

    pub fn unlock(&self, code: &str) -> Option<&str> {
        let code = code.trim().to_lowercase();
        self.codes.iter().find(|(_, c)| c.to_lowercase() == code).map(|(id, _)| id.as_str())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_open_their_deck() {
        let skins = Skins::parse("cats:KOT123, dogs : PIES ,default:X,broken,empty:");
        assert_eq!(skins.locked().collect::<Vec<_>>(), ["cats", "dogs"]);
        assert_eq!(skins.unlock(" kot123 "), Some("cats"));
        assert_eq!((skins.unlock("X"), skins.unlock("")), (None, None));
    }
}
