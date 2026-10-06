using System.Diagnostics;
using GameServer.Models.Enums;
using GameServer.Services;
using GameServer.Services.Bot;
using GameServer.Services.SelfPlay;

var argsMap = ParseArgs(args);
if (argsMap.ContainsKey("help"))
{
    Console.WriteLine("""
        Self-play generator for the neural bot.

          dotnet run --project GameServer.SelfPlay -c Release -- --games 20 --rollouts 4 --out ./game-logs

        The logged move is the one with the best average score after finishing the round,
        not the heuristic's own move. Hidden cards are reshuffled from the acting player's view.

          --games N            games to play (default 10)
          --out DIR            JSONL directory (default ./game-logs)
          --rollouts N         hidden-card samples per candidate (default 4, 0 = log the heuristic)
          --candidates N       legal actions scored at each decision (default 6)
          --margin N           points an alternative must beat the heuristic by (default 10)
          --workers N          parallel games (default: processor count)
          --seed N             (default 1)
          --mode MODE          Siadany (default) or Standard (klasyczny) — train them separately
          --players N          Standard only: 2 or 3 (default 3). Siadany is always 4
          --model PATH         network for this mode, used to finish hypothetical rounds
          --search-phases LIST Auction,IncreaseBet,CardDistribution,Playing
          --eval               play the model against the heuristic instead of writing logs

        Default --out is ./game-logs/siadany or ./game-logs/standard so the two rulesets stay apart.
        """);
    return 0;
}

var mode = ParseMode(argsMap.GetValueOrDefault("mode"));
var players = IntArg(argsMap, "players", mode == GameMode.Siadany ? 4 : 3);
if (mode == GameMode.Siadany)
    players = 4;
var games = IntArg(argsMap, "games", 10);
var seed = IntArg(argsMap, "seed", 1);
var rollouts = IntArg(argsMap, "rollouts", 4);
var candidates = IntArg(argsMap, "candidates", 6);
var margin = DoubleArg(argsMap, "margin", 10);
var workers = IntArg(argsMap, "workers", Environment.ProcessorCount);
var eval = argsMap.ContainsKey("eval");

NeuralBotPolicy? model = null;
if (argsMap.TryGetValue("model", out var modelPath))
{
    model = new NeuralBotPolicy(NeuralBotModel.Load(modelPath));
    Console.WriteLine($"Model: {modelPath}");
}

if (eval)
{
    if (model == null)
    {
        Console.Error.WriteLine("--eval needs --model PATH");
        return 1;
    }

    var clock = Stopwatch.StartNew();
    var stats = SelfPlayRunner.Evaluate(games, model, mode, players);
    var played = Math.Max(1, stats.Games - stats.Failed);
    Console.WriteLine(
        $"games={stats.Games} modelWins={stats.ModelWins} heuristicWins={stats.HeuristicWins} " +
        $"draws={stats.Draws} failed={stats.Failed} " +
        $"modelAvg={stats.ModelScore / played} heuristicAvg={stats.HeuristicScore / played} " +
        $"elapsed={clock.Elapsed}");
    return stats.Failed == stats.Games ? 1 : 0;
}

var outDir = argsMap.TryGetValue("out", out var dir)
    ? dir
    : Path.Combine(Directory.GetCurrentDirectory(), "game-logs", mode == GameMode.Siadany ? "siadany" : "standard");
var logger = new GameTrajectoryLogger(outDir);
var options = new SelfPlayOptions
{
    Determinizations = rollouts,
    MaxCandidates = Math.Max(1, candidates),
    Margin = margin,
    PlayoutPolicy = model,
    SearchPhases = ParsePhases(argsMap.GetValueOrDefault("search-phases"))
};

Console.WriteLine(
    $"Self-play: mode={mode} players={players} games={games} rollouts={rollouts} candidates={options.MaxCandidates} " +
    $"margin={margin} workers={workers} out={outDir}");

var finished = 0;
var failed = 0;
var clockAll = Stopwatch.StartNew();
var gate = new object();

Parallel.For(0, games, new ParallelOptions { MaxDegreeOfParallelism = Math.Max(1, workers) }, i =>
{
    var game = SelfPlayRunner.Create(mode, players, $"sp-{i}", logger);
    var result = SelfPlayRunner.PlaySearchGame(game, options, new Random(seed + i * 997));
    lock (gate)
    {
        if (result.Finished) finished++;
        else
        {
            failed++;
            if (failed <= 5)
                Console.Error.WriteLine($"game {i} failed: {result.Error}");
        }
        var done = finished + failed;
        if (done == games || done % 5 == 0)
            Console.WriteLine($"progress {done}/{games} finished={finished} failed={failed} elapsed={clockAll.Elapsed}");
    }
});

Console.WriteLine($"done finished={finished} failed={failed} elapsed={clockAll.Elapsed} logs={outDir}");
Console.WriteLine($"Train with: python train.py --logs {outDir} --include-bots --source search --mode {mode}");
return failed == games ? 1 : 0;

static Dictionary<string, string> ParseArgs(string[] argv)
{
    var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    for (var i = 0; i < argv.Length; i++)
    {
        if (!argv[i].StartsWith("--"))
            continue;
        var key = argv[i][2..];
        if (i + 1 < argv.Length && !argv[i + 1].StartsWith("--"))
            map[key] = argv[++i];
        else
            map[key] = "true";
    }
    return map;
}

static int IntArg(Dictionary<string, string> map, string key, int fallback) =>
    map.TryGetValue(key, out var raw) && int.TryParse(raw, out var value) ? value : fallback;

static double DoubleArg(Dictionary<string, string> map, string key, double fallback) =>
    map.TryGetValue(key, out var raw) && double.TryParse(raw, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var value) ? value : fallback;

static GameMode ParseMode(string? raw)
{
    if (string.IsNullOrWhiteSpace(raw) || raw.Equals("Siadany", StringComparison.OrdinalIgnoreCase))
        return GameMode.Siadany;
    if (raw.Equals("Standard", StringComparison.OrdinalIgnoreCase) || raw.Equals("klasyczny", StringComparison.OrdinalIgnoreCase))
        return GameMode.Standard;
    throw new ArgumentException($"Unknown --mode '{raw}'. Use Siadany or Standard.");
}

static HashSet<GamePhase> ParsePhases(string? raw)
{
    if (string.IsNullOrWhiteSpace(raw))
        return
        [
            GamePhase.Auction,
            GamePhase.IncreaseBet,
            GamePhase.CardDistribution,
            GamePhase.Playing
        ];

    return raw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
        .Select(p => Enum.Parse<GamePhase>(p, true))
        .ToHashSet();
}
