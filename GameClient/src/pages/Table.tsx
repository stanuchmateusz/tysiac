import { useRoomClosed } from "../services/roomClosed";
import { useNavigate, useParams } from "@solidjs/router";
import { batch, createEffect, createMemo, createSignal, Index, onCleanup, onMount, Show } from "solid-js";
import GameService from "../services/GameService";
import { createDealSounds } from "../services/dealSounds";
import MusicService from "../services/MusicService";
import type { Card, RematchVoteState, RoundSummary, UpdateContext } from "./Models";
import { cardSortCookieName, getCookie } from "../utils/Cookies";
import { canPlayCard, parseCardSort, sameCards, sortHand } from "../utils/CardUtils";
import { rememberPlayed } from "../utils/cardFlight";
import { dragged } from "../utils/drag";
import { notify } from "../utils/notifications";
import { watch } from "../utils/watch";
import { isTypingTarget, useKeyboardHints } from "../hooks/useKeyboardHints";
import Options from "../components/Options";
import OptionsButton from "../components/OptionButton";
import { preloadDeck } from "../components/CardComponent";
import BetModal from "../components/modals/BetModal";
import IncreaseBetModal from "../components/modals/IncreaseBetModal";
import TrumpModal from "../components/modals/TrumpModal";
import EndGameModal from "../components/modals/EndGameModal";
import ScoreModal from "../components/modals/ScoreModal";
import DisconnectedModal from "../components/modals/DisconnectedModal";
import RoundSummaryModal from "../components/modals/RoundSummaryModal";
import PlayerPosition from "../components/table/PlayerPosition";
import CardHand from "../components/table/CardHand";
import PassInfo from "../components/table/PassInfo";
import TableCards, { createLeader } from "../components/table/TableCards";
import TableCardsDropZone from "../components/table/TableCardsDropZone";
import TableHeader from "../components/table/TableHeader";

const AUCTION = 1;
const DISTRIBUTION = 2;
const PLAYING = 3;
const GAME_OVER = 4;
const SHOW_TABLE = 5;
const INCREASE_BET = 6;

const MAX_BET = 400;
const SUMMARY_SHOWN_FOR = 8000;

const LEFT = { position: "left-4 sm:left-6 top-1/2 -translate-y-1/2", cardDirection: "left" } as const;
const TOP = { position: "top-4 sm:top-6 left-1/2 -translate-x-1/2", cardDirection: "normal" } as const;
const RIGHT = { position: "right-4 sm:right-6 top-1/2 -translate-y-1/2", cardDirection: "right" } as const;
/** Where the other players sit, by how many there are. */
const SEATS = [[], [TOP], [LEFT, RIGHT], [LEFT, TOP, RIGHT]];

const Table = () => {
    const navigate = useNavigate();
    const params = useParams<{ gameCode: string }>();

    const [update, setUpdate] = createSignal<UpdateContext | null>(null);
    const [rematchVote, setRematchVote] = createSignal<RematchVoteState | null>(null);
    const [roundSummary, setRoundSummary] = createSignal<RoundSummary | null>(null);
    const [showEndGameModal, setShowEndGameModal] = createSignal(false);
    const [showScoreModal, setShowScoreModal] = createSignal(false);
    const [showTrumpModal, setShowTrumpModal] = createSignal(false);
    const [showOptions, setShowOptions] = createSignal(false);
    /** Card to play as soon as it is our turn. */
    const [cardInQueue, setCardInQueue] = createSignal<Card | null>(null);
    const [playersGivenCard, setPlayersGivenCard] = createSignal<string[]>([]);
    /** Card chosen with the keyboard. */
    const [selected, setSelected] = createSignal<string | null>(null);

    /** Sends a move and tells the player when it fails. */
    const send = (method: string, failure: string, ...args: unknown[]): Promise<boolean> => {
        const answer = GameService.connection?.invoke(method, params.gameCode, ...args) ?? Promise.reject();
        return answer.then(() => true, (error) => {
            console.error(`${method} failed:`, error);
            notify({ message: failure, type: "error" });
            return false;
        });
    };

    const listenForClosure = useRoomClosed(() => params.gameCode);
    onMount(() => {
        const connection = GameService.connection;
        if (!connection || connection.state === "Disconnected") {
            navigate("/join/" + params.gameCode, { replace: true });
            return;
        }
        const close = listenForClosure(connection);
        let summaryTimer: ReturnType<typeof setTimeout> | undefined;
        const dealSounds = createDealSounds();
        const handlers = {
            UpdateContext: (next: UpdateContext) => {
                dealSounds(connection.connectionId, next.gameCtx.gamePhase, [
                    next.userCtx.hand.length, ...next.userCtx.otherPlayersCards,
                ]);
                next.userCtx.hand = sameCards(next.userCtx.hand);
                next.gameCtx.cardsOnTable = sameCards(next.gameCtx.cardsOnTable ?? []);
                setUpdate(next);
            },
            RoundSummary: (summary: RoundSummary) => {
                setRoundSummary(summary);
                clearTimeout(summaryTimer);
                summaryTimer = setTimeout(() => setRoundSummary(null), SUMMARY_SHOWN_FOR);
            },
            RematchReady: (code: string) => navigate("/lobby/" + code, { replace: true }),
            RematchVoteUpdate: (vote: RematchVoteState) => setRematchVote(vote),
        };
        for (const [event, handler] of Object.entries(handlers)) connection.on(event, handler);
        onCleanup(() => {
            clearTimeout(summaryTimer);
            for (const [event, handler] of Object.entries(handlers)) connection.off(event, handler);
        });
        watch(() => [connection.connectionId], () => {
            if (!connection.connectionId) return;
            let left = false;
            const room = params.gameCode;
            onCleanup(() => { left = true; });
            connection.invoke("GetGameContext", room).catch(error => {
                if (left) return;
                if (error.message === "Game not found") return close(room, "missing");
                notify({ message: "Nie udało się pobrać kontekstu gry. Spróbuj ponownie.", type: "error" });
            });
        });
        preloadDeck();
    });

    const gameCtx = () => update()?.gameCtx;
    const userCtx = () => update()?.userCtx ?? null;
    const phase = createMemo(() => gameCtx()?.gamePhase);
    const trumpSuit = createMemo(() => gameCtx()?.trumpSuit);
    const hand = () => userCtx()?.hand ?? [];
    const otherPlayers = () => userCtx()?.otherPlayers ?? [];
    const isMyTurn = createMemo(() => {
        const current = gameCtx()?.currentPlayer?.connectionId;
        return !!current && current === GameService.connection?.connectionId;
    });
    const isMyTurnIn = (...phases: number[]) => isMyTurn() && phases.includes(phase() ?? -1);
    const playable = createMemo(() => {
        const [game, user] = [gameCtx(), userCtx()];
        return new Map(game && user ? user.hand.map((card) => [card.shortName, canPlayCard(card, game, user)]) : []);
    });
    const leader = createLeader(gameCtx);
    const playerOrder = createMemo(() => {
        const user = userCtx();
        return user ? [user.me, ...user.otherPlayers].map((p) => p.connectionId) : [];
    });
    const hasPassed = (connectionId?: string) =>
        phase() === AUCTION && !!gameCtx()?.passedPlayers?.some((p) => p.connectionId === connectionId);
    const canReceive = (connectionId: string) =>
        isMyTurnIn(DISTRIBUTION) && !playersGivenCard().includes(connectionId);

    // --- moves ---

    const minBet = createMemo(() => (gameCtx()?.currentBet ?? 100) + 10);
    const [bet, setBet] = createSignal(110);
    watch(() => [minBet()], () => setBet(minBet()));

    const raise = () => setBet((current) => Math.min(MAX_BET, current + 10));
    const lower = () => setBet((current) => Math.max(minBet(), current - 10));
    const pass = () => send("PassBid", "Nie udało się przekazać zakładu. Spróbuj ponownie.");
    const accept = () => send("PlaceBid", "Nie udało się zaakceptować zakładu. Spróbuj ponownie.", bet());

    const leave = () => {
        GameService.connection?.invoke("LeaveGame", params.gameCode).catch(() => undefined);
        navigate("/", { replace: true });
    };

    const giveCard = async (card: Card, connectionId: string) => {
        if (!canReceive(connectionId)) return;
        setPlayersGivenCard((given) => [...given, connectionId]);
        const failure = "Nie udało się przekazać karty. Spróbuj ponownie.";
        if (!(await send("GiveCard", failure, card.shortName, connectionId))) {
            setPlayersGivenCard((given) => given.filter((id) => id !== connectionId));
        }
    };

    const canPlayNow = (card: Card) => isMyTurnIn(PLAYING) && !!playable().get(card.shortName);

    const playCard = (card: Card, from?: DOMRect) => {
        if (!canPlayNow(card)) return;
        rememberPlayed(card, from);
        void send("PlayCard", "Nie udało się zagrać kartą. Spróbuj ponownie.", card.shortName);
        MusicService.playPlaceCard();
    };

    const canQueue = () => [PLAYING, SHOW_TABLE].includes(phase() ?? -1);

    /** Plays the card now, or keeps it for our turn. Also works while a finished trick is still on the table. */
    const queueCard = (card: Card | null) => {
        if (card && canPlayNow(card)) {
            setCardInQueue(null);
            playCard(card);
        } else if (canQueue()) {
            setCardInQueue(card);
        }
    };

    // Play the queued card once it is allowed. Forget it when it left the hand or the round is over.
    watch(() => [gameCtx()], () => {
        const card = cardInQueue();
        if (!card) return;
        const isValid = canQueue() && hand().some((c) => c.shortName === card.shortName);
        if (isValid && !canPlayNow(card)) return;
        setCardInQueue(null);
        if (isValid) playCard(card);
    });

    // --- sounds and windows that follow the game ---

    createEffect(() => isMyTurn() && MusicService.playBell());
    const cardsOnTable = createMemo(() => gameCtx()?.cardsOnTable.map((card) => card.shortName).join());
    watch(() => [cardsOnTable()], () => {
        if (cardsOnTable()) MusicService.playPlaceCard();
    });

    watch(() => [phase()], () => {
        if (phase() === DISTRIBUTION) setPlayersGivenCard([]);
        if (phase() === GAME_OVER) setShowEndGameModal(true);
    });

    let previousTrump: number | null | undefined;
    watch(() => [trumpSuit()], () => {
        const suit = trumpSuit();
        const isNew = previousTrump !== undefined && !!suit;
        previousTrump = suit;
        if (!isNew) return;
        setShowTrumpModal(true);
        MusicService.playMeld();
        const timer = setTimeout(() => setShowTrumpModal(false), 1000);
        onCleanup(() => {
            clearTimeout(timer);
            setShowTrumpModal(false);
        });
    });

    // --- keyboard ---

    const someoneIsMissing = createMemo(() => !!gameCtx()?.disconnectedPlayers?.length);
    const keyboardActive = createMemo(() =>
        !showOptions() && !showScoreModal() && !showEndGameModal() && !someoneIsMissing());
    const hintsVisible = useKeyboardHints(keyboardActive, isMyTurn, () => setSelected(null));

    /** Cards the arrows go through: only legal ones when it is time to play. */
    const reachable = createMemo(() => {
        if (![AUCTION, DISTRIBUTION, PLAYING, SHOW_TABLE, INCREASE_BET].includes(phase() ?? -1)) return [];
        const sorted = sortHand(hand(), parseCardSort(getCookie(cardSortCookieName)), trumpSuit());
        const cards = isMyTurnIn(PLAYING) ? sorted.filter((card) => playable().get(card.shortName)) : sorted;
        return cards.map((card) => card.shortName);
    });
    // When the chosen card is gone, the one in its place takes over.
    let selectedIndex = 0;
    watch(() => [reachable()], () => {
        const [current, cards] = [selected(), reachable()];
        if (!current) return;
        const index = cards.indexOf(current);
        selectedIndex = index >= 0 ? index : Math.max(0, Math.min(selectedIndex, cards.length - 1));
        setSelected(cards[selectedIndex] ?? null);
    });

    const receivers = createMemo(() => otherPlayers().map((p) => p.connectionId).filter(canReceive));
    const receiverHint = (connectionId: string) => {
        const index = hintsVisible() ? receivers().indexOf(connectionId) : -1;
        return index === -1 ? undefined : String(index + 1);
    };

    /** What a key does now, or null. */
    const keyAction = (event: KeyboardEvent): (() => unknown) | null => {
        const { key, repeat } = event;
        if (isMyTurnIn(AUCTION, INCREASE_BET)) {
            if (key === "ArrowLeft") return lower;
            if (key === "ArrowRight") return raise;
            if (key === "Enter" && !repeat) return accept;
            if (key === "Escape" && !repeat) return pass;
            return null;
        }
        const cards = reachable();
        if ((key === "ArrowLeft" || key === "ArrowRight") && cards.length > 0) {
            return () => {
                const index = cards.indexOf(selected() ?? "");
                const step = key === "ArrowRight" ? 1 : -1;
                selectedIndex = index === -1 ? 0 : (index + step + cards.length) % cards.length;
                setSelected(cards[selectedIndex]);
            };
        }
        const card = hand().find((c) => c.shortName === selected());
        if (!card || repeat) return null;
        if ((key === "Enter" || key === " ") && isMyTurnIn(PLAYING)) return () => playCard(card);
        const receiver = /^[123]$/.test(key) ? receivers()[Number(key) - 1] : undefined;
        return receiver ? () => giveCard(card, receiver) : null;
    };

    watch(() => [keyboardActive()], () => {
        if (!keyboardActive()) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
            const onButton = event.target instanceof HTMLButtonElement && !event.target.closest("[data-hand-card]");
            if (onButton && (event.key === "Enter" || event.key === " ")) return;
            const action = keyAction(event);
            if (!action) return;
            event.preventDefault();
            batch(action);
        };
        window.addEventListener("keydown", onKeyDown);
        onCleanup(() => window.removeEventListener("keydown", onKeyDown));
    });

    const copyWatchLink = () =>
        navigator.clipboard.writeText(`${window.location.origin}/watch/${params.gameCode}`).then(
            () => notify({ message: "Skopiowano link do oglądania.", type: "success" }),
            () => notify({ message: "Nie udało się skopiować linku.", type: "error" }),
        );

    return (
        <>
            <OptionsButton showOptions={() => setShowOptions(true)} />
            <DisconnectedModal
                open={someoneIsMissing()}
                disconnectedCount={gameCtx()?.disconnectedPlayers.length ?? 0}
                onLeave={leave}
            />
            <EndGameModal
                open={showEndGameModal()}
                gameUserCtx={userCtx()}
                gameMode={gameCtx()?.gameMode}
                gameId={gameCtx()?.gameId}
                rematchVote={rematchVote()}
                onLeave={leave}
                onReplay={() => navigate("/replay/" + gameCtx()?.gameId)}
                onVoteRematch={(accepted) => send("VoteRematch", "Nie udało się zapisać głosu na rewanż.", accepted)}
                onCancelRematch={() => send("CancelRematchVote", "Nie udało się cofnąć głosu.")}
            />
            <ScoreModal
                open={showScoreModal() && !showEndGameModal()}
                gameUserCtx={userCtx()}
                gameMode={gameCtx()?.gameMode}
                onClose={() => setShowScoreModal(false)}
            />
            <PassInfo open={hasPassed(userCtx()?.me.connectionId)} />
            <BetModal
                open={isMyTurnIn(AUCTION)}
                currentBet={bet()}
                onRaise={raise}
                onLower={lower}
                onPass={pass}
                onAccept={accept}
                minBet={minBet()}
                maxBet={MAX_BET}
                hintsVisible={hintsVisible()}
            />
            <IncreaseBetModal
                open={isMyTurnIn(INCREASE_BET)}
                currentBet={bet()}
                onRaise={raise}
                onLower={lower}
                onPass={pass}
                onAccept={accept}
                minBet={minBet()}
                maxBet={MAX_BET}
                hintsVisible={hintsVisible()}
            />
            <TrumpModal open={showTrumpModal()} trumpSuit={trumpSuit()} />
            <RoundSummaryModal
                roundSummary={roundSummary()}
                gameMode={gameCtx()?.gameMode}
                otherPlayers={otherPlayers()}
                onClose={() => setRoundSummary(null)}
            />
            <div class="h-screen p-2 sm:p-3 gap-2 sm:gap-3 w-full flex flex-col">
                <div class={`flex-1 min-h-0 flex flex-col gap-2 sm:gap-3 ${someoneIsMissing() ? "pointer-events-none select-none opacity-60" : ""}`}>
                    <TableHeader
                        gameCtx={gameCtx()}
                        gameUserCtx={userCtx()}
                        isMyTurn={isMyTurn()}
                        showScores={() => setShowScoreModal((shown) => !shown)}
                        handleLeaveRoom={leave}
                        onCopyWatch={copyWatchLink}
                    />
                    <div class="table-rail felt-bg w-full flex-1 min-h-0 flex relative overflow-hidden rounded-[2rem]">
                        <div class="w-full flex-1 flex">
                            <div class="flex-1 flex flex-col items-center justify-center relative p-4 sm:p-6 md:p-8">
                                <Index each={otherPlayers()}>
                                    {(player, index) => {
                                        const id = () => player().connectionId;
                                        const seat = () => SEATS[otherPlayers().length]?.[index];
                                        return (
                                            <Show when={seat()}>
                                                <PlayerPosition
                                                    player={player()}
                                                    position={seat()!.position}
                                                    cardDirection={seat()!.cardDirection}
                                                    cardCount={userCtx()?.otherPlayersCards[index]}
                                                    highlightGold={gameCtx()?.currentPlayer?.connectionId === id()}
                                                    hasPassed={hasPassed(id())}
                                                    isTakeWinner={phase() === SHOW_TABLE && gameCtx()?.takeWinner?.connectionId === id()}
                                                    isDropTargetActive={canReceive(id())}
                                                    onDrop={(card) => giveCard(card, id())}
                                                    hintKey={receiverHint(id())}
                                                />
                                            </Show>
                                        );
                                    }}
                                </Index>
                                <div class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full pointer-events-none">
                                    <TableCardsDropZone allowDropping={isMyTurnIn(PLAYING)} onDrop={playCard} />
                                    <TableCards gameCtx={gameCtx()} playerOrder={playerOrder()} leaderId={leader()} />
                                </div>
                                <div class={`absolute bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 w-full flex justify-center ${dragged() ? "z-40" : ""}`}>
                                    <CardHand
                                        cards={hand()}
                                        disabled={!isMyTurnIn(AUCTION, DISTRIBUTION, PLAYING)}
                                        playableCards={playable()}
                                        trumpSuit={trumpSuit()}
                                        selectedShortName={selected()}
                                        hintsVisible={hintsVisible() && !isMyTurnIn(AUCTION, INCREASE_BET)}
                                        confirmHint={isMyTurnIn(PLAYING)}
                                        statusHint={hintsVisible() && !isMyTurn() ? "Strzałki wybierają kartę. Zagrywasz w swojej turze." : undefined}
                                        onCardClick={queueCard}
                                        cardInQueue={cardInQueue()}
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                <Options isOpen={showOptions()} onClose={() => setShowOptions(false)} />
            </div>
        </>
    );
};

export default Table;
