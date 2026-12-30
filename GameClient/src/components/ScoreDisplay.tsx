import { Index } from "solid-js";
import type { GameContext, GameUserContext } from "../pages/Models";

type ScoreDisplayProps = {
    gameCtx?: GameContext | null;
    gameUserCtx?: GameUserContext | null;
};

const ACCENTS = ["border-navy-light", "border-wine-light", "border-brass"];

const ScoreDisplay = (props: ScoreDisplayProps) => {
    /** Ours first. Teams in Siadany, single players in Standard. */
    const scores = (): { label: string; score: number }[] => {
        const ctx = props.gameUserCtx;
        if (!ctx) return [];
        if (props.gameCtx?.gameMode === 0) {
            return [
                { label: "Nasza drużyna", score: ctx.myTeamScore[0] ?? 0 },
                { label: "Przeciwnicy", score: ctx.opponentScore[0] ?? 0 },
            ];
        }
        return [
            { label: ctx.me.nickname, score: ctx.myTeamScore[0] ?? 0 },
            ...ctx.otherPlayers.map((p, i) => ({ label: p.nickname, score: ctx.otherPlayersScores?.[i]?.[0] ?? 0 })),
        ];
    };

    return (
        <div class="flex gap-2 flex-wrap items-center">
            <Index each={scores()}>
                {(player, i) => (
                    <div class={`flex items-center gap-2 pl-2 pr-2.5 py-1 rounded bg-black/25 border-l-4 ${ACCENTS[i % ACCENTS.length]} ${i === 0 ? "ring-1 ring-brass/60" : ""}`}>
                        <span class="text-xs font-semibold text-paper/70 truncate max-w-[7rem]">{player().label}</span>
                        <span class="font-semibold text-paper tabular-nums text-lg leading-none">{player().score}</span>
                    </div>
                )}
            </Index>
        </div>
    );
};

export default ScoreDisplay;
