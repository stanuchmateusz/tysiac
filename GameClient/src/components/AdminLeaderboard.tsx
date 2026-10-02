import { useMemo } from "react";
import type { AdminGameLogSummary } from "../pages/Models";

type Row = {
    nickname: string;
    games: number;
    wins: number;
    scoreSum: number;
    humanOnly: number;
    withBots: number;
};

function teamName(team: number | string | null | undefined): string | null {
    if (team == null || team === "") return null;
    if (typeof team === "number") return `Team${team + 1}`;
    if (/^Team\d+$/.test(team)) return team;
    const asNumber = Number(team);
    if (!Number.isNaN(asNumber)) return `Team${asNumber + 1}`;
    return team;
}

function isHumanName(nickname: string): boolean {
    const trimmed = nickname.trim();
    return trimmed.length > 0 && trimmed !== "Bot" && !trimmed.startsWith("Seat ");
}

const AdminLeaderboard = ({ games }: { games: AdminGameLogSummary[] }) => {
    const rows = useMemo(() => {
        const byName = new Map<string, Row>();
        for (const game of games) {
            if (!game.finished) continue;
            const hasBot = game.players.some((player) => player.isBot);
            for (const player of game.players) {
                if (player.isBot || !isHumanName(player.nickname)) continue;
                const key = player.nickname.trim().toLowerCase();
                const row = byName.get(key) ?? {
                    nickname: player.nickname.trim(),
                    games: 0,
                    wins: 0,
                    scoreSum: 0,
                    humanOnly: 0,
                    withBots: 0,
                };
                row.games += 1;
                if (hasBot) row.withBots += 1;
                else row.humanOnly += 1;
                const team = teamName(player.team as number | string | null);
                if (team && game.finalScores && team in game.finalScores) {
                    row.scoreSum += game.finalScores[team];
                }
                if (team && game.winningTeams?.includes(team)) row.wins += 1;
                byName.set(key, row);
            }
        }
        return [...byName.values()].sort((a, b) =>
            b.wins - a.wins || (b.scoreSum / b.games) - (a.scoreSum / a.games) || b.games - a.games
        );
    }, [games]);

    if (rows.length === 0) {
        return (
            <div className="mb-4">
                <h3 className="font-semibold text-ink mb-2">Leaderboard</h3>
                <p className="text-ink-muted text-sm">No human players in finished games.</p>
            </div>
        );
    }

    return (
        <div className="mb-4">
            <h3 className="font-semibold text-ink mb-2">Leaderboard</h3>
            <p className="text-ink-muted text-xs mb-2">Finished games only. Bots and unnamed seats are left out.</p>
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-ink-muted">
                            <th className="py-1 pr-3 font-medium">#</th>
                            <th className="py-1 pr-3 font-medium">Player</th>
                            <th className="py-1 pr-3 font-medium">Games</th>
                            <th className="py-1 pr-3 font-medium">Wins</th>
                            <th className="py-1 pr-3 font-medium">Avg score</th>
                            <th className="py-1 pr-3 font-medium">Humans</th>
                            <th className="py-1 pr-3 font-medium">With bots</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.slice(0, 20).map((row, index) => (
                            <tr key={row.nickname} className="border-t border-paper-edge">
                                <td className="py-1.5 pr-3 tabular-nums text-ink-muted">{index + 1}</td>
                                <td className="py-1.5 pr-3 font-medium">{row.nickname}</td>
                                <td className="py-1.5 pr-3 tabular-nums">{row.games}</td>
                                <td className="py-1.5 pr-3 tabular-nums">{row.wins}</td>
                                <td className="py-1.5 pr-3 tabular-nums">{(row.scoreSum / row.games).toFixed(0)}</td>
                                <td className="py-1.5 pr-3 tabular-nums">{row.humanOnly}</td>
                                <td className="py-1.5 pr-3 tabular-nums">{row.withBots}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default AdminLeaderboard;
