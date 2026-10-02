import { useMemo, type RefObject } from "react";
import type { AdminSpectatorContext, GameUserContext } from "../../pages/Models";
import PlayerPosition from "./PlayerPosition";
import TableCards from "./TableCards";
import { FaCoins, FaStar } from "react-icons/fa";
import { SUIT_ICONS } from "../../utils/CardUtils";
import CardComponent from "../CardComponent";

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
        { position: "absolute bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2", cardDirection: "normal" },
        { position: "absolute top-4 sm:top-6 left-1/2 -translate-x-1/2", cardDirection: "normal" },
    ],
    3: [
        { position: "absolute bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2", cardDirection: "normal" },
        { position: "absolute left-4 sm:left-6 top-1/2 -translate-y-1/2", cardDirection: "left" },
        { position: "absolute right-4 sm:right-6 top-1/2 -translate-y-1/2", cardDirection: "right" },
    ],
    4: [
        { position: "absolute bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2", cardDirection: "normal" },
        { position: "absolute left-4 sm:left-6 top-1/2 -translate-y-1/2", cardDirection: "left" },
        { position: "absolute top-4 sm:top-6 left-1/2 -translate-x-1/2", cardDirection: "normal" },
        { position: "absolute right-4 sm:right-6 top-1/2 -translate-y-1/2", cardDirection: "right" },
    ],
};

type SpectatorTableProps = {
    spectatorCtx: AdminSpectatorContext;
    firstPlayerInCurrentTake: RefObject<string | null>;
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

const SpectatorTable = ({ spectatorCtx, firstPlayerInCurrentTake, hideHands = false }: SpectatorTableProps) => {
    const gameCtx = spectatorCtx.gameCtx;
    const players = spectatorCtx.players ?? [];
    const layout = SEAT_LAYOUTS[players.length] ?? [];

    const fakeUserCtx: GameUserContext = useMemo(() => ({
        me: spectatorCtx.players[0]?.player ?? { id: "", connectionId: "", nickname: "" },
        otherPlayers: spectatorCtx.players.slice(1).map((p) => p.player),
        otherPlayersCards: [],
        hand: [],
        myTeam: 0,
        myTeamScore: [],
        opponentScore: [],
        otherPlayersScores: [],
        myTeamRoundScore: 0,
        opponentRoundScore: 0,
    }), [spectatorCtx.players]);

    const matchScores = useMemo(() => {
        const groups = new Map<string, { names: string[]; score: number }>();
        for (const view of players) {
            const key = teamKey(view.team as number | string | null) ?? view.player.nickname;
            const score = view.score?.[0] ?? 0;
            const existing = groups.get(key);
            if (existing) existing.names.push(view.player.nickname);
            else groups.set(key, { names: [view.player.nickname], score });
        }
        return [...groups.entries()];
    }, [players]);

    const roundScores = spectatorCtx.teamRoundScores as unknown as Record<string, number> | undefined;

    if (!gameCtx) return null;

    return (
        <div className="flex-1 min-h-0 flex flex-col gap-2 sm:gap-3">
            <div className="hud flex flex-wrap gap-3 items-center justify-between px-4 py-2 text-sm">
                <div className="flex flex-wrap gap-4 items-center">
                    <div className="flex items-center gap-1.5">
                        <FaCoins className="text-brass" />
                        Bet: <span className="font-semibold text-brass-light tabular-nums">{gameCtx.currentBet}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <FaStar className="text-brass" />
                        Trump: {gameCtx.trumpSuit ? SUIT_ICONS[gameCtx.trumpSuit] : "—"}
                    </div>
                    <div className="text-paper/80">
                        Phase: {GAME_PHASES[gameCtx.gamePhase] ?? gameCtx.gamePhase}
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    {matchScores.map(([key, group], index) => (
                        <div
                            key={key}
                            className={`min-w-[8.5rem] rounded bg-black/25 border-l-4 px-2.5 py-1.5 ${TEAM_ACCENTS[index % TEAM_ACCENTS.length]}`}
                        >
                            <div className="flex items-baseline justify-between gap-3">
                                <span className="text-xs font-semibold text-paper/70">{teamLabel(key)}</span>
                                <span className="font-semibold text-paper tabular-nums text-xl leading-none">{group.score}</span>
                            </div>
                            <p className="text-[11px] text-paper/55 truncate">{group.names.join(", ")}</p>
                            <p className="text-[11px] text-brass-light/80 tabular-nums">round {roundPoints(roundScores, key)}</p>
                        </div>
                    ))}
                </div>
            </div>

            <div className="table-rail felt-bg rounded-[2rem] flex-1 relative flex items-center justify-center p-4 overflow-hidden">
                {players.map((playerView, index) => {
                    const seat = layout[index];
                    if (!seat) return null;
                    return (
                        <PlayerPosition
                            key={playerView.player.connectionId}
                            player={playerView.player}
                            position={seat.position}
                            cards={hideHands ? undefined : playerView.hand}
                            cardCount={hideHands ? (playerView.handCount ?? playerView.hand.length) : 0}
                            cardDirection={seat.cardDirection}
                            highlightGold={gameCtx.currentPlayer?.connectionId === playerView.player.connectionId}
                            hasPassed={gameCtx.gamePhase === 1 && !!gameCtx.passedPlayers?.find(
                                (p) => p.connectionId === playerView.player.connectionId
                            )}
                            isTakeWinner={gameCtx.gamePhase === 5 && gameCtx.takeWinner?.connectionId === playerView.player.connectionId}
                        />
                    );
                })}

                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full pointer-events-none">
                    <TableCards
                        gameCtx={gameCtx}
                        gameUserCtx={fakeUserCtx}
                        firstPlayerInCurrentTake={firstPlayerInCurrentTake}
                    />
                </div>
            </div>

            {!hideHands && spectatorCtx.remainingDeck && spectatorCtx.remainingDeck.length > 0 && (
                <div className="hud px-4 py-3">
                    <p className="text-paper/60 text-xs mb-2">
                        Remaining deck ({spectatorCtx.remainingDeck.length} cards)
                    </p>
                    <div className="flex flex-wrap gap-1 justify-center">
                        {spectatorCtx.remainingDeck.map((card, idx) => (
                            <CardComponent
                                key={card.shortName + idx}
                                card={card}
                                cardSizeRecord={{
                                    "xs": "w-8 h-11",
                                    "s": "w-9 h-13",
                                    "m": "w-10 h-14",
                                    "l": "w-12 h-17",
                                    "xl": "w-14 h-20",
                                    "xxl": "w-16 h-22",
                                    "xxxl": "w-18 h-24"
                                }}
                            />
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

export default SpectatorTable;
