import { useNavigate, useParams } from "react-router-dom";
import GameService from "../services/GameService";
import { useState, useRef, useEffect } from "react";
import { cardSortCookieName, getCookie } from "../utils/Cookies";
import type { Card, Player, RematchVoteState, RoundSummary, UpdateContext } from "./Models";
import BetModal from "../components/modals/BetModal";
import IncreaseBetModal from "../components/modals/IncreaseBetModal";
import PlayerPosition from "../components/table/PlayerPosition";
import CardHand from "../components/table/CardHand";
import Options from "../components/Options";
import MusicService from "../services/MusicService";

import { canPlayCard, parseCardSort, sortHand } from "../utils/CardUtils";
import TrumpModal from "../components/modals/TrumpModal";
import EndGameModal from "../components/modals/EndGameModal";
import ScoreModal from "../components/modals/ScoreModal";
import PassInfo from "../components/table/PassInfo";
import DisconnectedModal from "../components/modals/DisconnectedModal";
import OptionsButton from "../components/OptionButton";
import { useNotification } from "../utils/NotificationContext";

import TableCards from "../components/table/TableCards";
import { DndContext, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { DnDTypes } from "../utils/DndTypes";
import TableCardsDropZone from "../components/table/TableCardsDropZone";
import TableHeader from "../components/table/TableHeader";
import RoundSummaryModal from "../components/modals/RoundSummaryModal";
import { useDiscordLayout } from "../hooks/useDiscordLayout";
import { isTypingTarget, useKeyboardHints } from "../hooks/useKeyboardHints";


function navigableCards(
    hand: Card[],
    phase: number | undefined,
    playable: Map<string, boolean>,
    trumpSuit: number | null | undefined,
    onlyPlayable: boolean,
): Card[] {
    const sorted = sortHand(hand, parseCardSort(getCookie(cardSortCookieName)), trumpSuit);
    if (phase !== 1 && phase !== 2 && phase !== 3 && phase !== 5 && phase !== 6) return [];
    if (onlyPlayable) return sorted.filter((card) => playable.get(card.shortName));
    return sorted;
}

const GAME_STAGES: Record<number, string> = {
    0: "Start",
    1: "Auction",
    2: "Card Distribution",
    3: "Playing",
    4: "End",
    5: "ShowTable",
    6: "Increase Bet",
    999: "undefined"
}

const Table = () => {
    const navigate = useNavigate();
    const { notify } = useNotification();
    const { isCompact } = useDiscordLayout();
    const [showEndGameModal, setShowEndGameModal] = useState(false);
    const [rematchVote, setRematchVote] = useState<RematchVoteState | null>(null);
    const [showScoreModal, setShowScoreModal] = useState(false);
    const [showOptions, setShowOptions] = useState(false);
    const [updateCtx, setUpdateContext] = useState<UpdateContext | null>(null);
    const { gameCode } = useParams<{ gameCode: string }>();
    const [canPlayCardMap, setCanPlayCardMap] = useState<Map<string, boolean>>(new Map());
    const [roundSummary, setRoundSummary] = useState<RoundSummary | null>(null);
    const [cardInQueue, setCardInQueue] = useState<Card | null>(null);

    useEffect(() => {
        console.debug("Table component mounted, gameCode:", gameCode);
        const connection = GameService.connection;

        if (!connection || connection.state === "Disconnected") {

            navigate("/join/" + gameCode, { replace: true });
            return
        }

        //Handle updates of context
        const handleUpdate = (update: UpdateContext) => {
            setUpdateContext(update);
            console.debug("Update context received:", update);
        }

        const handleRoundSummary = (summary: RoundSummary) => {
            console.debug("Round summary received:", summary);
            setRoundSummary(summary);
            setTimeout(() => {
                console.debug("Removing round summary");
                setRoundSummary(null);
            }, 8000);
        }

        const handleRematchReady = (code: string) => {
            navigate("/lobby/" + code, { replace: true });
        };

        const handleRematchVote = (voteState: RematchVoteState) => {
            console.debug("Rematch vote received:", voteState);
            setRematchVote(voteState);
        };

        connection.on("UpdateContext", handleUpdate);
        connection.on("RoundSummary", handleRoundSummary);
        connection.on("RematchReady", handleRematchReady);
        connection.on("RematchVoteUpdate", handleRematchVote);

        //Get game ctx -> backend returns UpdateContext
        if (connection.state === "Connected") {
            connection.invoke("GetGameContext", gameCode)
                .catch(err => {
                    console.error("Error fetching game context:", err);
                    notify({
                        message: "Nie udało się pobrać kontekstu gry. Spróbuj ponownie.",
                        type: "error"
                    });
                });
        }

        return () => {
            connection.off("UpdateContext", handleUpdate);
            connection.off("RoundSummary", handleRoundSummary);
            connection.off("RematchReady", handleRematchReady);
            connection.off("RematchVoteUpdate", handleRematchVote);
        };

    }, [GameService.connection]);

    const gameCtx = updateCtx?.gameCtx;
    const gameUserCtx = updateCtx?.userCtx || null;
    const otherPlayers = gameUserCtx?.otherPlayers ?? [];
    const otherPlayersCards = gameUserCtx?.otherPlayersCards ?? [];
    const minBet = (gameCtx?.currentBet ?? 100) + 10;
    const maxBet = 400;
    const [bet, setBet] = useState(minBet);

    //debugging
    useEffect(() => {
        console.debug(
            "Table rendered with gameCtx:", gameCtx,
            "gameUserCtx:", gameUserCtx);
    }, [gameCtx, gameUserCtx]);

    const isCurrentPlayer = gameCtx?.currentPlayer.connectionId === GameService.connection?.connectionId;

    //sound logic
    useEffect(() => {
        if (isCurrentPlayer) {
            MusicService.playBell();
        }
    }, [isCurrentPlayer]);

    useEffect(() => {
        MusicService.playPlaceCard();
    }, [gameCtx?.cardsOnTable]);

    useEffect(() => {
        setBet(minBet);
    }, [minBet]);

    // Reset playersGivenCard when gamePhase changes to Card Distribution (2)
    useEffect(() => {
        if (gameCtx?.gamePhase === 2) {
            setPlayersGivenCard([]);
        }
        console.log("Game phase:", GAME_STAGES[gameCtx?.gamePhase ?? 999])
        if (gameCtx?.gamePhase === 4) { //end game
            setShowEndGameModal(true);
        }
    }, [gameCtx?.gamePhase]);

    const [playersGivenCard, setPlayersGivenCard] = useState<string[]>([]); // For tracking players to whom cards have been given in Game Phase 2

    // Modal for showing trump suit
    const [showTrumpModal, setShowTrumpModal] = useState(false);
    const prevTrumpSuit = useRef<number | null>(null);
    const trumpTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => {
        if (gameCtx && gameCtx.trumpSuit && prevTrumpSuit.current !== null && gameCtx.trumpSuit !== prevTrumpSuit.current) {
            setShowTrumpModal(true);
            MusicService.playMeld();
            if (trumpTimeout.current) clearTimeout(trumpTimeout.current);
            trumpTimeout.current = setTimeout(() => setShowTrumpModal(false), 1000);
        }
        if (gameCtx) prevTrumpSuit.current = gameCtx.trumpSuit;
    }, [gameCtx?.trumpSuit]);
    // END: Modal for showing trump suit

    // Functions to raise or lower the bet
    const handleRaise = () => setBet((current) => Math.min(maxBet, current + 10));
    const handleLower = () => setBet((current) => (current - 10 >= minBet ? current - 10 : current));

    // Function to pass the current bid
    const handlePass = () => {
        GameService.connection?.invoke("PassBid", gameCode)
            .catch(err => {
                console.error("Error passing bid:", err)
                notify({
                    message: "Nie udało się przekazać zakładu. Spróbuj ponownie.",
                    type: "error"
                });
            });
    };
    // Function to accept the current bet
    const handleAccept = () => {
        GameService.connection?.invoke("PlaceBid", gameCode, bet)
            .catch(err => {
                console.error("Error placing bid:", err)
                notify({
                    message: "Nie udało się zaakceptować zakładu. Spróbuj ponownie.",
                    type: "error"
                });
            });
    };

    const handleLeaveRoom = () => {
        GameService.connection?.invoke("LeaveGame", gameCode) //ignore errors, just leave
        navigate("/", { replace: true })
    }

    //Card droping logic
    const handleDropOnPlayer = (targetPlayerConnectionId: string | undefined, cardShortName: string) => {
        if (!targetPlayerConnectionId) {
            console.error("Invalid target player connection id")
            notify({
                message: "Nie udało się przekazać karty. Spróbuj ponownie.",
                type: "error"
            });
            return;
        }

        if (gameCtx?.gamePhase === 2 && isCurrentPlayer && !playersGivenCard.includes(targetPlayerConnectionId)) {
            GameService.connection?.invoke("GiveCard", gameCode, cardShortName, targetPlayerConnectionId)
                .catch(err => {
                    console.error("Error giving card:", err);
                    notify({
                        message: "Nie udało się przekazać karty. Spróbuj ponownie.",
                        type: "error"
                    });
                });
            setPlayersGivenCard(prev => [...prev, targetPlayerConnectionId]);
        }
    };

    const handleDropOnTable = (card: Card | undefined) => {

        if (!card) {
            console.error("Niepoprawna referencja karty! Skontaktuj się z administratorem!", card)
            notify(
                {
                    message: "Niepoprawna referencja karty! Skontaktuj się z administratorem!",
                    type: "error"
                }
            )
            return;
        }
        if (gameUserCtx && gameCtx?.gamePhase === 3 && isCurrentPlayer) {
            if (canPlayCard(card, gameCtx, gameUserCtx)) {
                GameService.connection?.invoke("PlayCard", gameCode, card.shortName)
                    .catch(err => {
                        console.error("Error playing card:", err);
                        notify({
                            message: "Nie udało się zagrać kartą. Spróbuj ponownie.",
                            type: "error"
                        });
                    });
                MusicService.playPlaceCard();
            } else {
                console.warn("Cannot play this card by drag:", card.shortName);
            }
        }
    };
    const sensors = useSensors(
        useSensor(TouchSensor),
        useSensor(MouseSensor)
    );
    const handleCardDrop = (event: DragEndEvent) => {
        if (event.over) {
            const targetId = event.over.id as string;
            if (targetId == DnDTypes.TABLE) {
                console.debug("Droped on the table", event.active);
                if (event.active.data.current && event.active.data.current.card) {
                    handleDropOnTable(event.active.data.current.card);
                } else {
                    console.error("Dragged card data is undefined!", event.active.data.current);
                }
            }
            else if (targetId.includes(DnDTypes.TABLE_PLAYER)) {
                let targetPlayerConnectionId: string | undefined = undefined;
                if (event.over.data.current) {
                    targetPlayerConnectionId = (event.over.data.current.player as Player).connectionId;
                }

                // Fallback for cases where dnd-kit does not expose current data reliably.
                if (!targetPlayerConnectionId) {
                    targetPlayerConnectionId = targetId.replace(DnDTypes.TABLE_PLAYER, "");
                }

                const card = event.active.id as string;
                console.debug("Droped on player ", event.active, targetPlayerConnectionId);
                handleDropOnPlayer(targetPlayerConnectionId, card);
            }
        }
    }
    // END: Handle card drag and drop
    const firstPlayerInCurrentTake = useRef<string>(gameUserCtx?.me.connectionId || "");
    useEffect(() => {
        if (gameCtx && gameCtx.cardsOnTable && gameCtx.cardsOnTable.length === 0 && gameCtx.currentPlayer) {
            firstPlayerInCurrentTake.current = gameCtx.currentPlayer.connectionId;
        }
        if (gameCtx && gameUserCtx) {
            const playableCards = new Map<string, boolean>();
            gameUserCtx.hand.forEach(card => {
                const isPlayable = canPlayCard(card, gameCtx, gameUserCtx);
                playableCards.set(card.shortName, isPlayable);
            });
            setCanPlayCardMap(playableCards);
            //enqueue card
            if (gameCtx?.gamePhase === 3 && isCurrentPlayer) {
                if (cardInQueue && playableCards.get(cardInQueue.shortName)) {
                    handleDropOnTable(cardInQueue);
                    setCardInQueue(null);
                }
            }
        }
    }, [gameCtx?.cardsOnTable, gameCtx?.currentPlayer]);

    // Modal for disconnected players
    const showDisconnectedModal = !!(gameCtx && gameCtx.disconnectedPlayers?.length > 0);
    const keyboardActive = !showOptions
        && !showScoreModal
        && !showEndGameModal
        && !showDisconnectedModal;
    const { hintsVisible, pointerTick } = useKeyboardHints(keyboardActive, isCurrentPlayer);
    const [selectedShortName, setSelectedShortName] = useState<string | null>(null);
    const selectedRef = useRef<string | null>(null);
    const selectedIndexRef = useRef(0);
    const actionsRef = useRef({
        dropTable: handleDropOnTable,
        dropPlayer: handleDropOnPlayer,
        raise: handleRaise,
        lower: handleLower,
        accept: handleAccept,
        pass: handlePass,
    });
    actionsRef.current = {
        dropTable: handleDropOnTable,
        dropPlayer: handleDropOnPlayer,
        raise: handleRaise,
        lower: handleLower,
        accept: handleAccept,
        pass: handlePass,
    };
    const tableRef = useRef({
        phase: gameCtx?.gamePhase as number | undefined,
        hand: gameUserCtx?.hand ?? [] as Card[],
        trumpSuit: gameCtx?.trumpSuit as number | null | undefined,
        playable: canPlayCardMap,
        otherPlayers,
        playersGivenCard,
        isCurrentPlayer,
    });
    tableRef.current = {
        phase: gameCtx?.gamePhase,
        hand: gameUserCtx?.hand ?? [],
        trumpSuit: gameCtx?.trumpSuit,
        playable: canPlayCardMap,
        otherPlayers,
        playersGivenCard,
        isCurrentPlayer,
    };

    useEffect(() => {
        if (pointerTick === 0) return;
        selectedRef.current = null;
        setSelectedShortName(null);
    }, [pointerTick]);

    useEffect(() => {
        const current = selectedRef.current;
        if (!current) return;
        const onlyPlayable = gameCtx?.gamePhase === 3 && isCurrentPlayer;
        const pool = navigableCards(
            gameUserCtx?.hand ?? [],
            gameCtx?.gamePhase,
            canPlayCardMap,
            gameCtx?.trumpSuit,
            onlyPlayable,
        );
        if (pool.length === 0) {
            selectedRef.current = null;
            setSelectedShortName(null);
            return;
        }
        const idx = pool.findIndex((card) => card.shortName === current);
        if (idx >= 0) {
            selectedIndexRef.current = idx;
            return;
        }
        const nextIdx = Math.min(selectedIndexRef.current, pool.length - 1);
        selectedRef.current = pool[nextIdx].shortName;
        selectedIndexRef.current = nextIdx;
        setSelectedShortName(pool[nextIdx].shortName);
    }, [gameUserCtx?.hand, canPlayCardMap, gameCtx?.gamePhase, gameCtx?.trumpSuit, isCurrentPlayer]);

    useEffect(() => {
        if (!keyboardActive) return;

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            if (isTypingTarget(event.target)) return;
            const onHandCard = event.target instanceof HTMLElement && !!event.target.closest("[data-hand-card]");
            if (
                event.target instanceof HTMLButtonElement
                && !onHandCard
                && (event.key === "Enter" || event.key === " ")
            ) {
                return;
            }

            const state = tableRef.current;
            const actions = actionsRef.current;
            const phase = state.phase;
            const canAct = state.isCurrentPlayer;

            if (canAct && (phase === 1 || phase === 6)) {
                if (event.key === "ArrowLeft") {
                    event.preventDefault();
                    actions.lower();
                } else if (event.key === "ArrowRight") {
                    event.preventDefault();
                    actions.raise();
                } else if (event.key === "Enter" && !event.repeat) {
                    event.preventDefault();
                    actions.accept();
                } else if (event.key === "Escape" && !event.repeat) {
                    event.preventDefault();
                    actions.pass();
                }
                return;
            }

            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                const pool = navigableCards(
                    state.hand,
                    phase,
                    state.playable,
                    state.trumpSuit,
                    phase === 3 && canAct,
                );
                if (pool.length === 0) return;
                event.preventDefault();
                const current = selectedRef.current;
                let nextIdx = 0;
                if (current) {
                    const idx = pool.findIndex((card) => card.shortName === current);
                    const dir = event.key === "ArrowRight" ? 1 : -1;
                    nextIdx = idx === -1 ? 0 : (idx + dir + pool.length) % pool.length;
                }
                selectedIndexRef.current = nextIdx;
                selectedRef.current = pool[nextIdx].shortName;
                setSelectedShortName(pool[nextIdx].shortName);
                return;
            }

            if (!canAct) return;

            if ((event.key === "Enter" || event.key === " ") && phase === 3 && !event.repeat) {
                const card = state.hand.find((item) => item.shortName === selectedRef.current);
                if (!card || !state.playable.get(card.shortName)) return;
                event.preventDefault();
                actions.dropTable(card);
                return;
            }

            if (phase === 2 && !event.repeat && (event.key === "1" || event.key === "2" || event.key === "3")) {
                const cardName = selectedRef.current;
                if (!cardName) return;
                const eligible = state.otherPlayers.filter(
                    (player) => !state.playersGivenCard.includes(player.connectionId),
                );
                const target = eligible[Number(event.key) - 1];
                if (!target) return;
                event.preventDefault();
                actions.dropPlayer(target.connectionId, cardName);
            }
        };

        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [keyboardActive]);

    const receiverHints = new Map<string, string>();
    if (gameCtx?.gamePhase === 2 && isCurrentPlayer && hintsVisible) {
        let receiverNumber = 0;
        for (const player of otherPlayers) {
            if (!playersGivenCard.includes(player.connectionId)) {
                receiverNumber += 1;
                receiverHints.set(player.connectionId, String(receiverNumber));
            }
        }
    }

    return (
        <>
            <OptionsButton showOptions={() => setShowOptions(true)} />
            <DisconnectedModal
                open={showDisconnectedModal}
                disconnectedCount={gameCtx?.disconnectedPlayers.length ?? 0}
                onLeave={handleLeaveRoom}
            />
            <EndGameModal
                open={showEndGameModal}
                gameUserCtx={gameUserCtx}
                gameMode={gameCtx?.gameMode}
                gameId={gameCtx?.gameId}
                rematchVote={rematchVote}
                onLeave={handleLeaveRoom}
                onReplay={gameCtx?.gameId ? () => navigate("/replay/" + gameCtx.gameId) : undefined}
                onVoteRematch={(accept = true) => {
                    GameService.connection?.invoke("VoteRematch", gameCode, accept).catch(() => {
                        notify({ message: "Nie udało się zapisać głosu na rewanż.", type: "error" });
                    });
                }}
                onCancelRematch={() => {
                    GameService.connection?.invoke("CancelRematchVote", gameCode).catch(() => {
                        notify({ message: "Nie udało się cofnąć głosu.", type: "error" });
                    });
                }}
                onDeclineRematch={() => {
                    GameService.connection?.invoke("VoteRematch", gameCode, false).catch(() => {
                        notify({ message: "Nie udało się odrzucić rewanżu.", type: "error" });
                    });
                }}
            />
            <ScoreModal
                open={showScoreModal && !showEndGameModal}
                gameUserCtx={gameUserCtx}
                gameMode={gameCtx?.gameMode}
                onClose={() => setShowScoreModal(false)}
            />
            <PassInfo
                open={gameCtx?.gamePhase === 1 && !!gameCtx?.passedPlayers?.find(p => p.connectionId === gameUserCtx?.me?.connectionId)}
            />
            <BetModal
                open={gameCtx?.gamePhase === 1 && isCurrentPlayer}
                currentBet={bet}
                onRaise={handleRaise}
                onLower={handleLower}
                onPass={handlePass}
                onAccept={handleAccept}
                minBet={minBet}
                maxBet={maxBet}
                hintsVisible={hintsVisible}
            />
            <IncreaseBetModal
                open={gameCtx?.gamePhase === 6 && isCurrentPlayer}
                currentBet={bet}
                onRaise={handleRaise}
                onLower={handleLower}
                onPass={handlePass}
                minBet={minBet}
                maxBet={maxBet}
                onAccept={handleAccept}
                hintsVisible={hintsVisible}
            />
            <TrumpModal
                open={showTrumpModal}
                trumpSuit={gameCtx?.trumpSuit}
            />
            <RoundSummaryModal
                roundSummary={roundSummary}
                gameMode={gameCtx?.gameMode}
                otherPlayers={gameUserCtx?.otherPlayers}
                onClose={() => setRoundSummary(null)}
            />
            <div className={`${isCompact ? "h-full min-h-0 p-1.5 gap-1.5" : "h-screen p-2 sm:p-3 gap-2 sm:gap-3"} w-full flex flex-col`}>
                <div className={`flex-1 min-h-0 flex flex-col gap-2 sm:gap-3 ${showDisconnectedModal ? 'pointer-events-none select-none opacity-60' : ''}`}>
                    <TableHeader
                        gameCtx={gameCtx}
                        gameUserCtx={gameUserCtx}
                        isMyTurn={isCurrentPlayer}
                        showScores={() => setShowScoreModal(s => !s)}
                        handleLeaveRoom={handleLeaveRoom}
                        onCopyWatch={gameCtx?.isPublic ? () => {
                            const link = `${window.location.origin}/watch/${gameCode}`;
                            navigator.clipboard.writeText(link).then(() => {
                                notify({ message: "Skopiowano link do oglądania.", type: "success" });
                            }).catch(() => {
                                notify({ message: "Nie udało się skopiować linku.", type: "error" });
                            });
                        } : undefined}
                    />
                    <div className={`table-rail felt-bg w-full flex-1 min-h-0 flex relative overflow-hidden ${isCompact ? "rounded-2xl" : "rounded-[2rem]"}`}>
                    <div className={`w-full flex-1 flex ${isCompact ? "scale-[0.88] origin-top" : ""}`}>
                        <div className="flex-1 flex flex-col items-center justify-center relative p-4 sm:p-6 md:p-8">
                            <DndContext sensors={sensors} onDragEnd={handleCardDrop}>
                                {(() => {
                                    const layouts: Record<number, Array<{ position: string; cardDirection: "normal" | "left" | "right" }>> = {
                                        1: [
                                            { position: "absolute top-4 sm:top-6 left-1/2 -translate-x-1/2", cardDirection: "normal" }
                                        ],
                                        2: [
                                            { position: "absolute left-4 sm:left-6 top-1/2 -translate-y-1/2", cardDirection: "left" },
                                            { position: "absolute right-4 sm:right-6 top-1/2 -translate-y-1/2", cardDirection: "right" }
                                        ],
                                        3: [
                                            { position: "absolute left-4 sm:left-6 top-1/2 -translate-y-1/2", cardDirection: "left" },
                                            { position: "absolute top-4 sm:top-6 left-1/2 -translate-x-1/2", cardDirection: "normal" },
                                            { position: "absolute right-4 sm:right-6 top-1/2 -translate-y-1/2", cardDirection: "right" }
                                        ]
                                    };

                                    const layout = layouts[otherPlayers.length] || [];
                                    return otherPlayers.map((player, index) => {
                                        const seat = layout[index];
                                        if (!seat) return null;
                                        return (
                                            <PlayerPosition
                                                key={player.connectionId}
                                                player={player}
                                                position={seat.position}
                                                cardCount={otherPlayersCards[index]}
                                                cardDirection={seat.cardDirection}
                                                highlightGold={gameCtx?.currentPlayer.connectionId === player.connectionId}
                                                hasPassed={gameCtx?.gamePhase === 1 && !!gameCtx?.passedPlayers?.find(p => p.connectionId === player.connectionId)}
                                                isTakeWinner={gameCtx?.gamePhase === 5 && gameCtx?.takeWinner?.connectionId === player.connectionId}
                                                isDropTargetActive={gameCtx?.gamePhase === 2 && isCurrentPlayer && !playersGivenCard.includes(player.connectionId)}
                                                hintKey={receiverHints.get(player.connectionId)}
                                            />
                                        );
                                    });
                                })()}
                                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full pointer-events-none">
                                    <TableCardsDropZone
                                        allowDroping={gameCtx?.gamePhase === 3 && isCurrentPlayer}
                                    />
                                    <TableCards
                                        gameCtx={gameCtx}
                                        gameUserCtx={gameUserCtx}
                                        firstPlayerInCurrentTake={firstPlayerInCurrentTake}
                                    />
                                </div>
                                <div className="absolute bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 w-full flex justify-center">
                                    <CardHand
                                        cards={gameUserCtx?.hand || []}
                                        disabled={!isCurrentPlayer || ![1, 2, 3, 5].includes(gameCtx?.gamePhase ?? -1) || gameCtx?.gamePhase === 5}
                                        playableCards={canPlayCardMap}
                                        trumpSuit={gameCtx?.trumpSuit}
                                        selectedShortName={selectedShortName}
                                        hintsVisible={hintsVisible && !(isCurrentPlayer && (gameCtx?.gamePhase === 1 || gameCtx?.gamePhase === 6))}
                                        confirmHint={gameCtx?.gamePhase === 3 && isCurrentPlayer}
                                        statusHint={hintsVisible && !isCurrentPlayer ? "Strzałki wybierają kartę. Zagrywasz w swojej turze." : undefined}
                                        onCardClick={(card: Card | null) => {
                                            if (card && gameCtx?.gamePhase === 3) {
                                                setCardInQueue(card);
                                                handleDropOnTable(card);
                                            } else {
                                                setCardInQueue(null);
                                            }
                                        }}
                                        cardInQueue={cardInQueue}
                                    />
                                </div>
                            </DndContext>
                        </div>
                    </div>
                    </div>
                </div>
                <Options isOpen={showOptions} onClose={() => setShowOptions(false)} />
            </div>
        </>
    );
};

export default Table;
