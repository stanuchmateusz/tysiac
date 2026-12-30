import { createMemo, For } from "solid-js";
import type { AdminGameLogSummary } from "../pages/Models";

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

const AdminMatchStats = (props: Props) => {
    const stats = createMemo(() => {
        const finished = props.games.filter((game) => game.finished);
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
            unfinished: props.games.length - finished.length,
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
    });

    const team1Share = () => stats().decided ? Math.round((stats().team1Wins / stats().decided) * 100) : 0;

    return (
        <div class="flex flex-col gap-4 mb-5">
            <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Stat label="Recorded" value={String(props.games.length)} hint={`${stats().finished} finished`} />
                <Stat label="Unfinished" value={String(stats().unfinished)} hint="stopped before game over" />
                <Stat label="Avg length" value={stats().avgDuration ? formatDuration(stats().avgDuration) : "—"} hint="finished games" />
                <Stat label="Avg margin" value={stats().avgMargin ? String(stats().avgMargin) : "—"} hint="winner minus next" />
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div class="rounded border border-paper-edge bg-paper-2/50 px-4 py-3">
                    <p class="text-xs uppercase tracking-wide text-ink-muted mb-2">Siadany wins</p>
                    {stats().decided === 0 ? (
                        <p class="text-sm text-ink-muted italic">No finished head-to-head games yet.</p>
                    ) : (
                        <>
                            <div class="flex h-3 overflow-hidden rounded-full bg-paper-edge">
                                <div class="bg-navy" style={{ width: `${team1Share()}%` }} />
                                <div class="bg-wine flex-1" />
                            </div>
                            <div class="mt-2 flex justify-between text-sm text-ink-soft tabular-nums">
                                <span>Team 1 · {stats().team1Wins}</span>
                                <span>Team 2 · {stats().team2Wins}</span>
                            </div>
                            {stats().otherWins > 0 && (
                                <p class="mt-1 text-xs text-ink-muted">{stats().otherWins} shared or other winners</p>
                            )}
                        </>
                    )}
                </div>
                <div class="rounded border border-paper-edge bg-paper-2/50 px-4 py-3">
                    <p class="text-xs uppercase tracking-wide text-ink-muted mb-2">Finished games</p>
                    <div class="flex gap-6 text-ink">
                        <div>
                            <p class="title text-2xl tabular-nums">{stats().siadany}</p>
                            <p class="text-xs text-ink-muted">Siadany</p>
                        </div>
                        <div>
                            <p class="title text-2xl tabular-nums">{stats().standard}</p>
                            <p class="text-xs text-ink-muted">Standard</p>
                        </div>
                        <div>
                            <p class="title text-2xl tabular-nums">{stats().botsOnly}</p>
                            <p class="text-xs text-ink-muted">Bots only</p>
                        </div>
                    </div>
                </div>
            </div>

            <div class="rounded border border-paper-edge bg-paper-2/50 px-4 py-3">
                <p class="text-xs uppercase tracking-wide text-ink-muted mb-2">Finished games, last {DAY_COUNT} days</p>
                <DayBars days={stats().days} />
            </div>
        </div>
    );
};

/** One bar per day with whole-number grid lines. */
const DayBars = (props: { days: { label: string; count: number }[] }) => {
    const highest = () => Math.max(1, ...props.days.map((day) => day.count));
    const step = () => {
        const power = 10 ** Math.floor(Math.log10(Math.max(1, highest() / 4)));
        return [1, 2, 5, 10].map((n) => n * power).find((n) => highest() / n <= 7)!;
    };
    const top = () => Math.ceil(highest() / step()) * step();
    const lines = () => Array.from({ length: top() / step() + 1 }, (_, i) => i * step());

    return (
        <div class="h-36 flex gap-2 text-[11px] text-ink-muted tabular-nums">
            <div class="relative mb-5 mt-1.5 w-5">
                <For each={lines()}>
                    {(value) => (
                        <span class="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(value / top()) * 100}%` }}>{value}</span>
                    )}
                </For>
            </div>
            <div class="relative flex-1 mt-1.5">
                <div class="absolute inset-x-0 top-0 bottom-5">
                    <For each={lines()}>
                        {(value) => <div class="absolute inset-x-0 border-t border-paper-edge/55" style={{ bottom: `${(value / top()) * 100}%` }} />}
                    </For>
                </div>
                <div class="absolute inset-0 flex">
                    <For each={props.days}>
                        {(day) => (
                            <div class="group flex-1 min-w-0 flex flex-col items-center" title={`${day.label}: ${day.count}`}>
                                <div class="flex-1 w-full flex items-end justify-center">
                                    <div
                                        class="w-4/5 max-w-7 rounded-t-[3px] bg-felt-600 group-hover:bg-brass"
                                        style={{ height: `${(day.count / top()) * 100}%` }}
                                    />
                                </div>
                                <span class="h-5 pt-1 leading-none">{day.label}</span>
                            </div>
                        )}
                    </For>
                </div>
            </div>
        </div>
    );
};

const Stat = (props: { label: string; value: string; hint: string }) => (
    <div class="rounded border border-paper-edge bg-paper-2/70 px-3 py-3">
        <p class="text-xs uppercase tracking-wide text-ink-muted">{props.label}</p>
        <p class="title text-3xl text-ink tabular-nums leading-tight mt-1">{props.value}</p>
        <p class="text-xs text-ink-soft mt-1">{props.hint}</p>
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
