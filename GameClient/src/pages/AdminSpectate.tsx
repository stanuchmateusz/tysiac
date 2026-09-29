import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import AdminService from "../services/AdminService";
import type { AdminSpectatorContext, GameUserContext } from "./Models";
import { adminTokenCookieName, getCookie } from "../utils/Cookies";
import PlayerPosition from "../components/table/PlayerPosition";
import TableCards from "../components/table/TableCards";
import { FaCoins, FaStar } from "react-icons/fa";
import { SUIT_ICONS } from "../utils/CardUtils";
import CardComponent from "../components/CardComponent";

const GAME_PHASES: Record<number, string> = {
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

const AdminSpectate = () => {
    const navigate = useNavigate();
    const { gameCode } = useParams<{ gameCode: string }>();
    const [spectatorCtx, setSpectatorCtx] = useState<AdminSpectatorContext | null>(null);
    const [error, setError] = useState<string | null>(null);
    const firstPlayerInCurrentTake = useRef<string | null>(null);

    useEffect(() => {
        const token = getCookie(adminTokenCookieName);
        if (!token || !gameCode) {
            navigate("/403", { replace: true });
            return;
        }

        const handleUpdate = (ctx: AdminSpectatorContext) => {
            setSpectatorCtx(ctx);
        };

        const init = async () => {
            try {
                const valid = await AdminService.validateToken(token);
                if (!valid) {
                    navigate("/403", { replace: true });
                    return;
                }
                AdminService.onSpectatorUpdate(handleUpdate);
                await AdminService.spectateGame(token, gameCode);
            } catch {
                setError("Failed to connect as spectator");
            }
        };

        init();

        return () => {
            AdminService.offSpectatorUpdate(handleUpdate);
            AdminService.stopSpectating(token, gameCode).catch(() => undefined);
        };
    }, [gameCode, navigate]);

    const gameCtx = spectatorCtx?.gameCtx;

    useEffect(() => {
        if (gameCtx && gameCtx.cardsOnTable?.length === 0 && gameCtx.currentPlayer) {
            firstPlayerInCurrentTake.current = gameCtx.currentPlayer.connectionId;
        }
    }, [gameCtx?.cardsOnTable, gameCtx?.currentPlayer]);

    const fakeUserCtx: GameUserContext | null = spectatorCtx
        ? {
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
        }
        : null;

    const players = spectatorCtx?.players ?? [];
    const layout = SEAT_LAYOUTS[players.length] ?? [];

    return (
        <div className="h-screen w-full flex flex-col p-2 sm:p-3 gap-2 sm:gap-3">
            <div className="hud px-4 py-2 text-center text-sm font-medium text-brass-light">
                Admin spectate (hidden) — <span className="font-mono">{gameCode}</span>
                <Link to="/sys/panel" className="ml-4 text-paper underline underline-offset-2 hover:text-brass-light">
                    Back to panel
                </Link>
            </div>

            {error && (
                <p className="text-wine-light text-center py-4">{error}</p>
            )}

            {!spectatorCtx && !error && (
                <p className="text-paper/70 text-center py-8">Connecting...</p>
            )}

            {spectatorCtx && gameCtx && (
                <div className="flex-1 min-h-0 flex flex-col gap-2 sm:gap-3">
                    <div className="hud flex flex-wrap gap-4 items-center px-4 py-2 text-sm">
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
                        {Object.entries(spectatorCtx.teamRoundScores).map(([team, score]) => (
                            <div key={team} className="text-paper/80 tabular-nums">
                                Team {team}: {score} pts
                            </div>
                        ))}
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
                                    cards={playerView.hand}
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

                    {spectatorCtx.remainingDeck && spectatorCtx.remainingDeck.length > 0 && (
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
            )}
        </div>
    );
};

export default AdminSpectate;
