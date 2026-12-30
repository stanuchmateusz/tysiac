use tysiac::action::Action;
use tysiac::bot;
use tysiac::card::{Card, GameMode};
use tysiac::game::{Game, Phase, Player, Seat, Settings, Team};
use tysiac::persist::PersistedTable;
use tysiac::selfplay::{Search, new_game, search};

fn human(name: &str) -> Player {
    Player::human(format!("conn-{name}"), name, Some(name.to_owned()))
}

fn table(humans: usize, seats: usize, settings: Settings) -> Game {
    let players =
        (0..seats).map(|i| if i < humans { human(&format!("h{i}")) } else { Player::bot(format!("bot{i}")) }).collect();
    Game::new("ROOM1".into(), players, settings, false, None).unwrap()
}

fn act_as_human(game: &mut Game, seat: Seat) {
    let action = match game.phase() {
        Phase::Auction | Phase::IncreaseBet => Action::Pass,
        _ => game.core.legal_actions(seat)[0],
    };
    game.act(seat, action).unwrap();
}

fn cards_in_play(game: &Game) -> Vec<Card> {
    let round = &game.core.round;
    let mut cards: Vec<Card> =
        game.core.hands.iter().flatten().chain(&round.musik).chain(&round.table).copied().collect();
    cards.sort_by_key(|c| c.index());
    cards
}

#[test]
fn a_passing_human_never_stalls_the_bots() {
    for players in [2, 3] {
        for allow_raise in [false, true] {
            let mut game = table(1, players, Settings { allow_raise, unlimited_win: false, mode: GameMode::Standard });
            let mut rng = fastrand::Rng::with_seed(9);
            game.start().unwrap();
            for _ in 0..4000 {
                match game.phase() {
                    Phase::GameOver => break,
                    Phase::ShowTable => drop(game.complete_take().unwrap()),
                    _ if game.core.current() == 0 => act_as_human(&mut game, 0),
                    _ => bot::take_turn(&mut game, None, &mut rng).unwrap(),
                }
            }
            assert_eq!(game.phase(), Phase::GameOver, "players={players} raise={allow_raise}");
        }
    }
}

#[test]
fn moves_out_of_turn_are_refused() {
    let mut game = table(4, 4, Settings::default());
    game.start().unwrap();
    let before = game.describe();
    let refused = |game: &mut Game, seat, action| game.act(seat, action).unwrap_err().to_string();
    assert_eq!(refused(&mut game, 1, Action::Bid(110)), "It's not your turn");
    assert_eq!(refused(&mut game, 1, Action::Pass), "It's not your turn");
    assert_eq!(refused(&mut game, 0, Action::Bid(100)), "Bid must be higher");
    assert_eq!(refused(&mut game, 0, Action::Bid(115)), "Bid must be divisible by 10");
    let card = game.core.hands[0][0];
    assert_eq!(refused(&mut game, 0, Action::Give(card, 1)), "Invalid State!");
    assert_eq!(refused(&mut game, 0, Action::Play(card)), "Invalid gamePhase:Auction");
    assert_eq!(game.describe(), before);
}

#[test]
fn auction_winner_takes_the_musik_and_shares_it() {
    let mut game = table(4, 4, Settings::default());
    game.start().unwrap();
    assert_eq!(cards_in_play(&game).len(), 24);
    game.act(0, Action::Bid(110)).unwrap();
    for seat in 1..4 {
        game.act(seat, Action::Pass).unwrap();
    }
    assert_eq!((game.phase(), game.core.current()), (Phase::CardDistribution, 0));
    assert_eq!(game.core.hands[0].len(), 9);
    for seat in 1..4 {
        let card = game.core.hands[0][0];
        game.act(0, Action::Give(card, seat)).unwrap();
    }
    assert_eq!((game.phase(), game.core.current()), (Phase::Playing, 0));
    assert!(game.core.hands.iter().all(|h| h.len() == 6));

    for _ in 0..4 {
        let seat = game.core.current();
        act_as_human(&mut game, seat);
    }
    assert_eq!(game.phase(), Phase::ShowTable);
    let winner = game.core.take_winner().unwrap();
    assert!(game.complete_take().unwrap().is_none());
    assert_eq!((game.phase(), game.core.current()), (Phase::Playing, winner));
    assert!(game.core.round.won_take[game.core.team_of(winner).0 as usize]);
}

#[test]
fn round_scores_follow_the_bid() {
    // (cards, bid won by team 0, totals before, expected change)
    let cases = [
        ([100, 20], 100, [0, 0], [100, 20]),
        ([90, 30], 100, [0, 0], [-100, 30]),
        ([95, 25], 90, [0, 900], [90, 0]),
        ([96, 24], 90, [0, 890], [90, 20]),
    ];
    for (cards, bet, before, expected) in cases {
        let mut game = table(4, 4, Settings::default());
        let core = &mut game.core;
        for (total, scores) in before.iter().zip(&mut core.scores) {
            scores.push(*total);
        }
        core.round.bet = bet;
        core.round.bid_winner = 0;
        core.round.points[..2].copy_from_slice(&cards);
        core.score_round();
        let got = [core.round_delta(Team(0)), core.round_delta(Team(1))];
        assert_eq!(got, expected, "{cards:?} bet {bet} from {before:?}");
    }
}

#[test]
fn an_action_leaves_a_cloned_state_alone() {
    let mut game = new_game(GameMode::Siadany, 4, "clone".into(), 1, None).unwrap();
    game.start().unwrap();
    let snapshot = game.core.clone();
    game.act(0, Action::Pass).unwrap();
    assert_ne!(snapshot, game.core);
}

#[test]
fn hidden_cards_are_redealt_without_touching_the_actor() {
    let mut game = new_game(GameMode::Siadany, 4, "hidden".into(), 1, None).unwrap();
    game.start().unwrap();
    let (own, before, cards) = (game.core.hands[0].clone(), game.describe(), cards_in_play(&game));
    game.core.shuffle_hidden(0, &mut fastrand::Rng::with_seed(1));
    assert_eq!(game.core.hands[0], own);
    assert_ne!(game.describe(), before);
    assert_eq!(cards_in_play(&game), cards);
    assert_eq!(cards.len(), 24);
}

#[test]
fn search_returns_a_legal_action() {
    let mut game = new_game(GameMode::Siadany, 4, "teacher".into(), 1, None).unwrap();
    game.start().unwrap();
    let options = Search { samples: 2, candidates: 3, margin: 0.0, ..Default::default() };
    let action = search(&game.core, 0, &options, &mut fastrand::Rng::with_seed(2)).unwrap();
    assert!(game.core.legal_actions(0).contains(&action));
}

#[test]
fn a_saved_table_comes_back_the_same_at_every_step() {
    let settings = Settings { allow_raise: true, ..Default::default() };
    let mut game = table(1, 4, settings);
    let mut rng = fastrand::Rng::with_seed(3);
    game.start().unwrap();
    for _ in 0..200 {
        let json = serde_json::to_string(&PersistedTable::of(&game)).unwrap();
        let restored = serde_json::from_str::<PersistedTable>(&json).unwrap().restore(None).unwrap();
        assert_eq!(restored.describe(), game.describe());
        assert_eq!(restored.game_id, game.game_id);
        assert_eq!(restored.away(), [0]);
        match game.phase() {
            Phase::GameOver => break,
            Phase::ShowTable => drop(game.complete_take().unwrap()),
            _ if game.core.current() == 0 => act_as_human(&mut game, 0),
            _ => bot::take_turn(&mut game, None, &mut rng).unwrap(),
        }
    }
}

#[test]
fn a_player_is_found_again_after_their_connection_changed() {
    let mut game = table(1, 3, Settings { mode: GameMode::Standard, ..Default::default() });
    game.pause(0);
    assert_eq!(game.find_actor("someone", Some("missing")), None);
    assert_eq!(game.find_actor("new-conn", Some("h0")), Some(0));
    assert_eq!(game.player(0).connection_id, "new-conn");
    assert!(game.away().is_empty());
}

#[test]
fn rematch_needs_every_human_who_is_still_here() {
    let mut game = table(2, 4, Settings::default());
    game.vote_rematch(0, true);
    assert_eq!((game.rematch_state().votes_needed, game.rematch_state().votes_count), (2, 1));
    assert!(!game.try_start_rematch());
    game.vote_rematch(1, false);
    assert_eq!(game.rematch_state().declined_player_ids, ["h1"]);
    assert!(!game.try_start_rematch());
    game.clear_vote(0);
    assert_eq!(game.rematch_state().votes_count, 0);
    game.vote_rematch(0, true);
    game.abandon(1);
    assert_eq!(game.rematch_state().votes_needed, 1);
    assert!(game.try_start_rematch());
    assert!(!game.try_start_rematch(), "a rematch starts once");
}
