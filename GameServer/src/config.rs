//! Settings come from environment variables, the same ones docker-compose passes from `.env`.

use std::collections::HashMap;
use std::path::PathBuf;

pub struct Config {
    values: HashMap<String, String>,
}

const DEFAULT_ORIGINS: &str = "http://localhost:5173,http://tysiac.crabdance.com:5173,\
https://tysiac.crabdance.com:5173,http://tysiac.crabdance.com,https://tysiac.crabdance.com";

impl Config {
    pub fn from_env() -> Config {
        Config { values: std::env::vars().collect() }
    }

    pub fn from_pairs(pairs: &[(&str, &str)]) -> Config {
        Config { values: pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect() }
    }

    /// A value that is set and not blank.
    pub fn get(&self, key: &str) -> Option<&str> {
        self.values.get(key).map(|v| v.trim()).filter(|v| !v.is_empty())
    }

    pub fn flag(&self, key: &str) -> bool {
        self.get(key).is_some_and(|v| ["1", "true", "yes"].iter().any(|t| v.eq_ignore_ascii_case(t)))
    }

    pub fn list(&self, key: &str) -> Vec<String> {
        split_list(self.get(key).unwrap_or(""))
    }

    pub fn dir(&self, key: &str, default: &str) -> PathBuf {
        PathBuf::from(self.get(key).unwrap_or(default))
    }

    pub fn cors_origins(&self) -> Vec<String> {
        split_list(self.get("CORS_ORIGINS").unwrap_or(DEFAULT_ORIGINS))
    }
}

fn split_list(raw: &str) -> Vec<String> {
    raw.split([',', ';']).map(str::trim).filter(|v| !v.is_empty()).map(str::to_owned).collect()
}
