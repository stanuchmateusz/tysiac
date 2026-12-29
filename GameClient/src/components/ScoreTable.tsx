import { For, Show } from "solid-js";
import type { GameUserContext } from "../pages/Models";
import ScoreChart, { type ScoreSeries } from "./ScoreChart";

type Props = {
    gameUserCtx: GameUserContext | null;
    gameMode?: number; // 0 = Siadany, 1 = Standard
};

type Column = ScoreSeries & { textColor: string };

const COLORS = [
    { color: "#2e5378", textColor: "text-navy" },
    { color: "#8e2a33", textColor: "text-wine" },
    { color: "#9a6b1f", textColor: "text-ochre" },
];

const trendColor = (current: number, previous: number | undefined) => {
    if (previous === undefined || current === previous) return "text-ink";
    return current > previous ? "text-felt-500 font-semibold" : "text-wine-light font-semibold";
};

const ScoreTable = (props: Props) => {
    const teams = () => props.gameMode === 0;

    /** Scores from the first round on. The server sends the newest first, with a starting zero at the end. */
    const columns = (): Column[] => {
        const ctx = props.gameUserCtx;
        if (!ctx) return [];
        const all: [string, number[]][] = teams()
            ? [["Nasza drużyna", ctx.myTeamScore], ["Przeciwnicy", ctx.opponentScore]]
            : [
                [ctx.me?.nickname || "Ja", ctx.myTeamScore],
                ...ctx.otherPlayers.map((p, i): [string, number[]] => [p.nickname, ctx.otherPlayersScores?.[i] ?? []]),
            ];
        const length = Math.min(...all.map(([, scores]) => scores.length));
        return all.map(([label, scores], i) => ({
            label,
            data: scores.slice(0, length).reverse().slice(1),
            ...COLORS[i % COLORS.length],
        }));
    };
    const rounds = () => columns()[0]?.data.map((_, i) => i) ?? [];
    const Score = (p: { column: Column; round: number }) => (
        <td class={`text-center ${trendColor(p.column.data[p.round], p.column.data[p.round - 1] ?? 0)}`}>{p.column.data[p.round]}</td>
    );

    return (
        <div class="w-full">
            <div class="rounded border border-paper-edge bg-[#fffaf0] overflow-hidden">
                <div class="max-h-72 overflow-y-auto">
                    <table class="data-table text-ink">
                        <thead>
                            <tr>
                                <th class="text-left">Runda</th>
                                <For each={columns()}>
                                    {(column, i) => (
                                        <>
                                            <Show when={teams() && i() === 1}><th class="text-center">Różnica</th></Show>
                                            <th class={`text-center ${column.textColor}`}>{column.label}</th>
                                        </>
                                    )}
                                </For>
                            </tr>
                        </thead>
                        <tbody>
                            <For each={rounds()}>
                                {(round) => (
                                    <tr>
                                        <td class="text-ink-muted">{round + 1}</td>
                                        <For each={columns()}>
                                            {(column, i) => (
                                                <>
                                                    <Show when={teams() && i() === 1}>
                                                        <td class="text-center text-ink-muted">
                                                            {Math.abs(columns()[0].data[round] - columns()[1].data[round])}
                                                        </td>
                                                    </Show>
                                                    <Score column={column} round={round} />
                                                </>
                                            )}
                                        </For>
                                    </tr>
                                )}
                            </For>
                        </tbody>
                    </table>
                    <Show when={rounds().length === 0}>
                        <p class="text-center text-sm text-ink-muted italic py-4">Jeszcze nie rozegrano żadnej rundy.</p>
                    </Show>
                </div>

                <Show when={rounds().length > 1}>
                    <div class="border-t border-paper-edge p-3">
                        <ScoreChart series={columns()} />
                    </div>
                </Show>
            </div>
        </div>
    );
};

export default ScoreTable;
