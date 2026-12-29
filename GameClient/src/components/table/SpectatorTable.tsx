import { createMemo, Index, Show } from "solid-js";
import type { AdminSpectatorContext } from "../../pages/Models";
import PlayerPosition from "./PlayerPosition";
import TableCards from "./TableCards";
import { FaCoins, FaStar } from "../icons";
import { sameCards, SUIT_ICONS } from "../../utils/CardUtils";
import CardComponent, { SMALL_CARD_SIZE } from "../CardComponent";

export const GAME_PHASES: Record<number, string> = {
    0: "Start",
    1: "Auction",
    2: "Distribution",
    3: "Playing",
    4: "Game Over",
    5: "Show Table",
    6: "Increase Bet",
};

const SEAT_LAYOUTS: Record<number, Array<{ position: string; cardDirection: "normal" | "left" | "right" }>> = {
    2: [
        { position: "bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2", cardDirection: "normal" },
        { position: "top-4 sm:top-6 left-1/2 -translate-x-1/2", cardDirection: "normal" },
    ],
    3: [
        { position: "bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2", cardDirection: "normal" },
        { position: "left-4 sm:left-6 top-1/2 -translate-y-1/2", cardDirection: "left" },
        { position: "right-4 sm:right-6 top-1/2 -translate-y-1/2", cardDirection: "right" },
    ],
    4: [
        { position: "bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2", cardDirection: "normal" },
        { position: "left-4 sm:left-6 top-1/2 -translate-y-1/2", cardDirection: "left" },
        { position: "top-4 sm:top-6 left-1/2 -translate-x-1/2", cardDirection: "normal" },
        { position: "right-4 sm:right-6 top-1/2 -translate-y-1/2", cardDirection: "right" },
    ],
};

type SpectatorTableProps = {
    spectatorCtx: AdminSpectatorContext;
    /** Who played the first card of the trick. */
    leaderId: string | null;
    hideHands?: boolean;
};

const TEAM_ACCENTS = ["border-navy-light", "border-wine-light", "border-brass", "border-felt-400"];

function teamKey(team: number | string | null | undefined): string | null {
    if (team == null || team === "") return null;
    if (typeof team === "number") return `Team${team + 1}`;
    if (/^Team\d+$/.test(team)) return team;
    const asNumber = Number(team);
    if (!Number.isNaN(asNumber)) return `Team${asNumber + 1}`;
    return team;
}

function teamLabel(key: string): string {
    const match = /^Team(\d+)$/.exec(key);
    return match ? `Team ${match[1]}` : key;
}

function roundPoints(scores: Record<string, number> | undefined, key: string): number {
    if (!scores) return 0;
    if (key in scores) return scores[key];
    const match = /^Team(\d+)$/.exec(key);
    if (!match) return 0;
    const index = String(Number(match[1]) - 1);
    return scores[index] ?? 0;
}

const SpectatorTable = (props: SpectatorTableProps) => {
    const gameCtx = () => props.spectatorCtx.gameCtx;
    const players = () => props.spectatorCtx.players ?? [];
    const layout = () => SEAT_LAYOUTS[players().length] ?? [];

    const matchScores = createMemo(() => {
        const groups = new Map<string, { names: string[]; score: number }>();
        for (const view of players()) {
            const key = teamKey(view.team as number | string | null) ?? view.player.nickname;
            const score = view.score?.[0] ?? 0;
            const existing = groups.get(key);
            if (existing) existing.names.push(view.player.nickname);
            else groups.set(key, { names: [view.player.nickname], score });
        }
        return [...groups.entries()];
    });

    const roundScores = () => props.spectatorCtx.teamRoundScores as unknown as Record<string, number> | undefined;

    return <>{!gameCtx() ? null : (
        <div class="flex-1 min-h-0 flex flex-col gap-2 sm:gap-3">
            <div class="hud flex flex-wrap gap-3 items-center justify-between px-4 py-2 text-sm">
                <div class="flex flex-wrap gap-4 items-center">
                    <div class="flex items-center gap-1.5">
                        <FaCoins class="text-brass" />
                        Bet: <span class="font-semibold text-brass-light tabular-nums">{gameCtx().currentBet}</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <FaStar class="text-brass" />
                        Trump: {gameCtx().trumpSuit ? SUIT_ICONS[gameCtx().trumpSuit] : "—"}
                    </div>
                    <div class="text-paper/80">
                        Phase: {GAME_PHASES[gameCtx().gamePhase] ?? gameCtx().gamePhase}
                    </div>
                </div>
                <div class="flex flex-wrap gap-2">
                    {matchScores().map(([key, group], index) => (
                        <div
                            class={`min-w-[8.5rem] rounded bg-black/25 border-l-4 px-2.5 py-1.5 ${TEAM_ACCENTS[index % TEAM_ACCENTS.length]}`}
                        >
                            <div class="flex items-baseline justify-between gap-3">
                                <span class="text-xs font-semibold text-paper/70">{teamLabel(key)}</span>
                                <span class="font-semibold text-paper tabular-nums text-xl leading-none">{group.score}</span>
                            </div>
                            <p class="text-[11px] text-paper/55 truncate">{group.names.join(", ")}</p>
                            <p class="text-[11px] text-brass-light/80 tabular-nums">round {roundPoints(roundScores(), key)}</p>
                        </div>
                    ))}
                </div>
            </div>

            <div class="table-rail felt-bg rounded-[2rem] flex-1 relative flex items-center justify-center p-4 overflow-hidden">
                <Index each={players()}>{(view, index) => {
                    const seat = () => layout()[index];
                    return <Show when={seat()}>
                        <PlayerPosition
                            player={view().player}
                            position={seat()!.position}
                            cards={props.hideHands ? undefined : sameCards(view().hand)}
                            cardCount={props.hideHands ? (view().handCount ?? view().hand.length) : 0}
                            cardDirection={seat()!.cardDirection}
                            highlightGold={gameCtx().currentPlayer?.connectionId === view().player.connectionId}
                            hasPassed={gameCtx().gamePhase === 1 && !!gameCtx().passedPlayers?.find(
                                (p) => p.connectionId === view().player.connectionId
                            )}
                            isTakeWinner={gameCtx().gamePhase === 5 && gameCtx().takeWinner?.connectionId === view().player.connectionId}
                        />
                    </Show>;
                }}</Index>

                <div class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full pointer-events-none">
                    <TableCards
                        gameCtx={{ ...gameCtx(), cardsOnTable: sameCards(gameCtx().cardsOnTable ?? []) }}
                        playerOrder={players().map((p) => p.player.connectionId)}
                        leaderId={props.leaderId}
                    />
                </div>
            </div>

            {!props.hideHands && props.spectatorCtx.remainingDeck && props.spectatorCtx.remainingDeck.length > 0 && (
                <div class="hud px-4 py-3">
                    <p class="text-paper/60 text-xs mb-2">
                        Remaining deck ({props.spectatorCtx.remainingDeck.length} cards)
                    </p>
                    <div class="flex flex-wrap gap-1 justify-center">
                        {props.spectatorCtx.remainingDeck.map((card) => (
                            <CardComponent
                                card={card}
                                cardSizeRecord={SMALL_CARD_SIZE}
                            />
                        ))}
                    </div>
                </div>
            )}
        </div>
    )}</>;
};

export default SpectatorTable;
