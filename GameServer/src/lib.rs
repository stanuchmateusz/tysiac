//! Server of the card game Tysiąc. Start reading at `game` (rules), `hub` (realtime API) and `http`.

pub mod action;
pub mod auth;
pub mod bot;
pub mod card;
pub mod config;
pub mod contexts;
pub mod db;
pub mod discord_bot;
pub mod game;
pub mod http;
pub mod hub;
pub mod lobby;
pub mod nickname;
pub mod persist;
pub mod replay;
pub mod selfplay;
pub mod skins;
pub mod telemetry;
