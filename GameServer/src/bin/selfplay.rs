//! Bots play bots: writes training logs for `ml/train.py`, or measures a trained model.

use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Instant;

use anyhow::{Context, bail, ensure};
use tysiac::bot::{Model, Policy, parse_phases};
use tysiac::card::GameMode;
use tysiac::selfplay::{EvalStats, Search, evaluate, new_game, play_search_game};
use tysiac::telemetry::TrajectoryLogger;

#[global_allocator]
static ALLOCATOR: mimalloc::MiMalloc = mimalloc::MiMalloc;

const HELP: &str = "\
Usage: selfplay [options]

  --games N          games to play (default 10)
  --mode MODE        Siadany (4 players) or Standard (2-3 players)
  --players N        players at a Standard table (default 3)
  --out DIR          where the logs go (default ./game-logs/<mode>)
  --rollouts N       hidden-card samples per candidate; 0 plays the plain heuristic (default 4)
  --candidates N     actions scored per decision (default 6)
  --margin X         points an action must beat the heuristic by (default 10)
  --search-phases P  comma separated phases to search in (default: all)
  --model FILE       network that finishes rollouts, or plays with --eval
  --eval             play the model against the heuristic instead of writing logs
  --workers N        threads (default: all cores)
  --seed N           (default 1)";

struct Options {
    games: usize,
    mode: GameMode,
    players: Option<usize>,
    out: Option<PathBuf>,
    model: Option<PathBuf>,
    eval: bool,
    workers: usize,
    seed: u64,
    search: Search,
}

fn parse_args() -> anyhow::Result<Option<Options>> {
    let mut options = Options {
        games: 10,
        mode: GameMode::Siadany,
        players: None,
        out: None,
        model: None,
        eval: false,
        workers: std::thread::available_parallelism().map_or(1, |n| n.get()),
        seed: 1,
        search: Search::default(),
    };
    let mut args = std::env::args().skip(1);
    while let Some(flag) = args.next() {
        match flag.as_str() {
            "--help" | "-h" => return Ok(None),
            "--eval" => {
                options.eval = true;
                continue;
            }
            _ => {}
        }
        let value = args.next().with_context(|| format!("{flag} needs a value"))?;
        let bad = || format!("bad value for {flag}: {value}");
        match flag.as_str() {
            "--games" => options.games = value.parse().with_context(bad)?,
            "--players" => options.players = Some(value.parse().with_context(bad)?),
            "--out" => options.out = Some(value.into()),
            "--model" => options.model = Some(value.into()),
            "--workers" => options.workers = value.parse::<usize>().with_context(bad)?.max(1),
            "--seed" => options.seed = value.parse().with_context(bad)?,
            "--rollouts" => options.search.samples = value.parse().with_context(bad)?,
            "--candidates" => options.search.candidates = value.parse().with_context(bad)?,
            "--margin" => options.search.margin = value.parse().with_context(bad)?,
            "--search-phases" => options.search.phases = parse_phases(Some(&value))?,
            "--mode" => {
                options.mode = match value.to_lowercase().as_str() {
                    "siadany" => GameMode::Siadany,
                    "standard" | "klasyczny" => GameMode::Standard,
                    _ => bail!(bad()),
                }
            }
            _ => bail!("unknown option {flag}"),
        }
    }
    Ok(Some(options))
}

fn main() -> anyhow::Result<()> {
    let Some(mut options) = parse_args()? else {
        println!("{HELP}");
        return Ok(());
    };
    let mode = options.mode;
    let players = match mode {
        GameMode::Siadany => 4,
        GameMode::Standard => options.players.unwrap_or(3),
    };
    ensure!(mode == GameMode::Siadany || (2..=3).contains(&players), "Standard is for 2 or 3 players");
    let policy = match &options.model {
        Some(path) => Some(Arc::new(Policy::shared(Model::load(path)?))),
        None => None,
    };
    if options.eval {
        return eval(&options, &*policy.context("--eval needs --model")?, players);
    }
    options.search.playout = policy;

    let name = mode.name();
    let out = options.out.clone().unwrap_or_else(|| PathBuf::from("game-logs").join(name.to_lowercase()));
    let logger = Arc::new(TrajectoryLogger::new(&out, true)?);
    println!(
        "Self-play: {} {name} games, {players} players, {} threads -> {}",
        options.games,
        options.workers,
        out.display()
    );

    let started = Instant::now();
    let (next, finished, failed) = (AtomicUsize::new(0), AtomicUsize::new(0), AtomicUsize::new(0));
    std::thread::scope(|scope| {
        for _ in 0..options.workers.min(options.games) {
            scope.spawn(|| {
                loop {
                    let i = next.fetch_add(1, Ordering::Relaxed);
                    if i >= options.games {
                        return;
                    }
                    let seed = options.seed.wrapping_add(i as u64 * 997);
                    let mut rng = fastrand::Rng::with_seed(seed ^ 0x5eed);
                    let result = new_game(mode, players, format!("sp-{i}"), seed, Some(logger.clone()))
                        .and_then(|mut game| play_search_game(&mut game, &options.search, &mut rng));
                    if let Err(error) = result {
                        failed.fetch_add(1, Ordering::Relaxed);
                        eprintln!("game {i} failed: {error}");
                    }
                    let done = finished.fetch_add(1, Ordering::Relaxed) + 1;
                    if done % (options.games / 20).max(1) == 0 {
                        println!("{done}/{} ({:.1}s)", options.games, started.elapsed().as_secs_f64());
                    }
                }
            });
        }
    });
    logger.flush();
    let failed = failed.into_inner();
    println!("done games={} failed={failed} elapsed={:.1}s", options.games - failed, started.elapsed().as_secs_f64());
    println!("Train with: python train.py --logs {} --include-bots --source search --mode {name}", out.display());
    ensure!(failed == 0, "{failed} games failed");
    Ok(())
}

fn eval(options: &Options, model: &Policy, players: usize) -> anyhow::Result<()> {
    let started = Instant::now();
    let teams = if options.mode == GameMode::Siadany { 2 } else { players };
    // Whole laps per thread, so the model sits at every side equally often.
    let share = options.games.div_ceil(options.workers).next_multiple_of(teams);
    let mut total = EvalStats::default();
    std::thread::scope(|scope| {
        let mut threads = Vec::new();
        for start in (0..options.games).step_by(share.max(1)) {
            let games = share.min(options.games - start);
            let seed = options.seed.wrapping_add(start as u64 * 997);
            threads.push(scope.spawn(move || evaluate(games, model, options.mode, players, seed)));
        }
        for thread in threads {
            let part = thread.join().expect("evaluation thread");
            total.games += part.games;
            total.model_wins += part.model_wins;
            total.heuristic_wins += part.heuristic_wins;
            total.draws += part.draws;
            total.failed += part.failed;
            total.model_score += part.model_score;
            total.heuristic_score += part.heuristic_score;
        }
    });
    let played = (total.games - total.failed).max(1) as f64;
    println!(
        "games={} modelWins={} heuristicWins={} draws={} failed={} modelAvg={:.1} heuristicAvg={:.1} elapsed={:.1}s",
        total.games,
        total.model_wins,
        total.heuristic_wins,
        total.draws,
        total.failed,
        total.model_score as f64 / played,
        total.heuristic_score as f64 / played,
        started.elapsed().as_secs_f64()
    );
    Ok(())
}
