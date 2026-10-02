import { useMemo } from "react";
import { Bar } from "react-chartjs-2";
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    BarElement,
    Tooltip,
} from "chart.js";
import type { AdminGameLogSummary } from "../pages/Models";

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip);

const DAY_COUNT = 14;

type Props = {
    games: AdminGameLogSummary[];
};

function prettyTeam(name: string): string {
    const match = /^Team(\d+)$/.exec(name);
    return match ? `Team ${match[1]}` : name;
}

function formatDuration(ms: number): string {
    const minutes = Math.round(ms / 60000);
    if (minutes < 1) return "<1m";
    if (minutes < 60) return `${minutes}m`;
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function dayKey(date: Date): string {
    const month = `${date.getMonth() + 1}`.padStart(2, "0");
    const day = `${date.getDate()}`.padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
}

const AdminMatchStats = ({ games }: Props) => {
    const stats = useMemo(() => {
        const finished = games.filter((game) => game.finished);
        const siadany = finished.filter((game) => game.gameMode === 0).length;
        const botsOnly = finished.filter((game) => game.players.every((player) => player.isBot)).length;
        const durations = finished
            .map((game) => new Date(game.lastEventAt).getTime() - new Date(game.startedAt).getTime())
            .filter((ms) => ms > 0);
        const avgDuration = durations.length
            ? durations.reduce((sum, ms) => sum + ms, 0) / durations.length
            : 0;

        let team1Wins = 0;
        let team2Wins = 0;
        let otherWins = 0;
        const margins: number[] = [];
        for (const game of finished) {
            const winners = game.winningTeams ?? [];
            if (winners.includes("Team1") && !winners.includes("Team2")) team1Wins++;
            else if (winners.includes("Team2") && !winners.includes("Team1")) team2Wins++;
            else if (winners.length) otherWins++;

            const scores = Object.values(game.finalScores ?? {}).sort((a, b) => b - a);
            if (scores.length >= 2) margins.push(scores[0] - scores[1]);
        }
        const decided = team1Wins + team2Wins;
        const avgMargin = margins.length
            ? Math.round(margins.reduce((sum, value) => sum + value, 0) / margins.length)
            : 0;

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const days: { key: string; label: string; count: number }[] = [];
        for (let offset = DAY_COUNT - 1; offset >= 0; offset--) {
            const date = new Date(today);
            date.setDate(today.getDate() - offset);
            days.push({
                key: dayKey(date),
                label: `${date.getDate()}.${date.getMonth() + 1}`,
                count: 0,
            });
        }
        const byDay = new Map(days.map((day) => [day.key, day]));
        for (const game of finished) {
            const bucket = byDay.get(dayKey(new Date(game.startedAt)));
            if (bucket) bucket.count++;
        }

        return {
            finished: finished.length,
            unfinished: games.length - finished.length,
            siadany,
            standard: finished.length - siadany,
            botsOnly,
            avgDuration,
            team1Wins,
            team2Wins,
            otherWins,
            decided,
            avgMargin,
            days,
        };
    }, [games]);

    const chartData = {
        labels: stats.days.map((day) => day.label),
        datasets: [
            {
                data: stats.days.map((day) => day.count),
                backgroundColor: "#1d4a35",
                hoverBackgroundColor: "#c9a45c",
                borderRadius: 3,
                maxBarThickness: 28,
            },
        ],
    };

    const team1Share = stats.decided ? Math.round((stats.team1Wins / stats.decided) * 100) : 0;

    return (
        <div className="flex flex-col gap-4 mb-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Stat label="Recorded" value={String(games.length)} hint={`${stats.finished} finished`} />
                <Stat label="Unfinished" value={String(stats.unfinished)} hint="stopped before game over" />
                <Stat label="Avg length" value={stats.avgDuration ? formatDuration(stats.avgDuration) : "—"} hint="finished games" />
                <Stat label="Avg margin" value={stats.avgMargin ? String(stats.avgMargin) : "—"} hint="winner minus next" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded border border-paper-edge bg-paper-2/50 px-4 py-3">
                    <p className="text-xs uppercase tracking-wide text-ink-muted mb-2">Siadany wins</p>
                    {stats.decided === 0 ? (
                        <p className="text-sm text-ink-muted italic">No finished head-to-head games yet.</p>
                    ) : (
                        <>
                            <div className="flex h-3 overflow-hidden rounded-full bg-paper-edge">
                                <div className="bg-navy" style={{ width: `${team1Share}%` }} />
                                <div className="bg-wine flex-1" />
                            </div>
                            <div className="mt-2 flex justify-between text-sm text-ink-soft tabular-nums">
                                <span>Team 1 · {stats.team1Wins}</span>
                                <span>Team 2 · {stats.team2Wins}</span>
                            </div>
                            {stats.otherWins > 0 && (
                                <p className="mt-1 text-xs text-ink-muted">{stats.otherWins} shared or other winners</p>
                            )}
                        </>
                    )}
                </div>
                <div className="rounded border border-paper-edge bg-paper-2/50 px-4 py-3">
                    <p className="text-xs uppercase tracking-wide text-ink-muted mb-2">Finished games</p>
                    <div className="flex gap-6 text-ink">
                        <div>
                            <p className="title text-2xl tabular-nums">{stats.siadany}</p>
                            <p className="text-xs text-ink-muted">Siadany</p>
                        </div>
                        <div>
                            <p className="title text-2xl tabular-nums">{stats.standard}</p>
                            <p className="text-xs text-ink-muted">Standard</p>
                        </div>
                        <div>
                            <p className="title text-2xl tabular-nums">{stats.botsOnly}</p>
                            <p className="text-xs text-ink-muted">Bots only</p>
                        </div>
                    </div>
                </div>
            </div>

            <div className="rounded border border-paper-edge bg-paper-2/50 px-4 py-3">
                <p className="text-xs uppercase tracking-wide text-ink-muted mb-2">Finished games, last {DAY_COUNT} days</p>
                <div className="h-36">
                    <Bar
                        data={chartData}
                        options={{
                            responsive: true,
                            maintainAspectRatio: false,
                            plugins: { legend: { display: false }, tooltip: { displayColors: false } },
                            scales: {
                                x: {
                                    grid: { display: false },
                                    ticks: { color: "#85765f", maxRotation: 0, autoSkip: true, font: { size: 11 } },
                                },
                                y: {
                                    beginAtZero: true,
                                    ticks: { color: "#85765f", precision: 0, font: { size: 11 } },
                                    grid: { color: "rgba(205,187,148,0.55)" },
                                },
                            },
                        }}
                    />
                </div>
            </div>
        </div>
    );
};

const Stat = ({ label, value, hint }: { label: string; value: string; hint: string }) => (
    <div className="rounded border border-paper-edge bg-paper-2/70 px-3 py-3">
        <p className="text-xs uppercase tracking-wide text-ink-muted">{label}</p>
        <p className="title text-3xl text-ink tabular-nums leading-tight mt-1">{value}</p>
        <p className="text-xs text-ink-soft mt-1">{hint}</p>
    </div>
);

export function formatMatchResult(game: AdminGameLogSummary): string {
    if (!game.finished) return "Unfinished";
    const scores = Object.entries(game.finalScores ?? {})
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, score]) => score);
    const winners = (game.winningTeams ?? []).map(prettyTeam);
    const scoreText = scores.length ? scores.join("–") : "";
    if (winners.length && scoreText) return `${winners.join(", ")} won ${scoreText}`;
    if (winners.length) return `Won by ${winners.join(", ")}`;
    return scoreText || "Finished";
}

export default AdminMatchStats;
