import { createMemo, createSignal, For, Index, onCleanup, onMount, Show } from "solid-js";
import type { AdminSpectatorContext } from "../../pages/Models";
import Avatar from "../Avatar";
import { cardSortCookieName, getCookie } from "../../utils/Cookies";
import "./spectator.css";
import TableCards, { SLOTS } from "./TableCards";
import { FaCoins, FaStar } from "../icons";
import { parseCardSort, sameCards, sortHand, SUIT_ICONS } from "../../utils/CardUtils";
import CardComponent from "../CardComponent";

export const GAME_PHASES: Record<number, string> = {
    0: "Start",
    1: "Licytacja",
    2: "Rozdawanie kart",
    3: "Rozgrywka",
    4: "Koniec gry",
    5: "Koniec lewy",
    6: "Podbicie",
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
    return match ? `Drużyna ${match[1]}` : key;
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
    let surface!: HTMLDivElement;
    onMount(() => {
        const observer = new ResizeObserver(([entry]) => {
            const { width, height } = entry.contentRect;
            surface.style.setProperty("--cw", width / 100 + "px");
            surface.style.setProperty("--ch", height / 100 + "px");
            surface.style.setProperty("--trick-scale", String(Math.min(1, width / 530, (height - 160) / 495)));
        });
        observer.observe(surface);
        onCleanup(() => observer.disconnect());
    });
    const gameCtx = () => props.spectatorCtx.gameCtx;
    const players = () => props.spectatorCtx.players ?? [];
    // Seat order is stable even when a reconnect replaces a connection id.
    const [selected, setSelected] = createSignal(0);
    const bottom = () => selected() < players().length ? selected() : 0;
    const seats = createMemo(() => [...players().slice(bottom()), ...players().slice(0, bottom())]);
    const sort = parseCardSort(getCookie(cardSortCookieName));
    const turn = () => gameCtx().gamePhase === 5 ? gameCtx().takeWinner :
        gameCtx().gamePhase === 4 ? null : gameCtx().currentPlayer;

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

    return (
        <div class="flex-1 min-h-0 flex flex-col gap-2">
            <div class="hud flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <div class="flex items-center gap-3">
                    <span class="font-semibold">{GAME_PHASES[gameCtx().gamePhase]}</span>
                    <span class="flex items-center gap-1"><FaCoins class="text-brass" /> Stawka <b>{gameCtx().currentBet}</b></span>
                    <span class="flex items-center gap-1"><FaStar class="text-brass" /> Atut <b>{SUIT_ICONS[gameCtx().trumpSuit] ?? "—"}</b></span>
                </div>
                <label class="flex items-center gap-2 text-brass-light">
                    Perspektywa
                    <select class="rounded-md border border-brass/50 bg-felt-950 text-paper py-1.5 px-2 max-w-40 cursor-pointer"
                        onChange={(e) => setSelected(Number(e.currentTarget.value))}>
                        <Index each={players()}>{(view, i) =>
                            <option value={i} selected={bottom() === i}>{view().player.nickname}</option>
                        }</Index>
                    </select>
                </label>
                <div class="flex gap-2 max-w-full max-sm:w-full">
                    <Index each={matchScores()}>{(entry, index) => (
                        <div class={`min-w-0 flex-1 sm:w-32 rounded bg-black/25 border-l-4 px-2 py-1 ${TEAM_ACCENTS[index]}`}>
                            <div class="truncate text-xs text-paper/80" title={teamLabel(entry()[0])}>{entry()[1].names.join(" · ")}</div>
                            <div class="flex flex-wrap items-baseline justify-between gap-x-1 tabular-nums">
                                <b class="text-lg leading-tight">{entry()[1].score}</b>
                                <span class="text-xs text-brass-light">Runda {roundPoints(roundScores(), entry()[0])}</span>
                            </div>
                        </div>
                    )}</Index>
                </div>
            </div>

            <div ref={surface} class="spectator-table table-rail felt-bg rounded-[2rem] flex-1 relative overflow-hidden">
                <Index each={seats()}>{(view, index) => {
                    const id = () => view().player.connectionId;
                    const position = () => SLOTS[seats().length][index];
                    const active = () => turn()?.connectionId === id();
                    const status = () => {
                        if (gameCtx().disconnectedPlayers?.some(p => p.connectionId === id())) return "Offline";
                        if (gameCtx().gamePhase === 1 && gameCtx().passedPlayers?.some(p => p.connectionId === id())) return "Pas";
                        if (active()) return gameCtx().gamePhase === 5 ? "Lewa" : "Ruch";
                    };
                    const hand = createMemo(() => props.hideHands ? [] : sameCards(index === 0
                        ? sortHand(view().hand, sort, gameCtx().trumpSuit) : view().hand));
                    const count = () => view().handCount ?? view().hand.length;
                    return (
                        <button type="button" class="spectator-seat" data-position={position()} data-seat={id()}
                            aria-label={`Perspektywa: ${view().player.nickname}, kart: ${count()}`}
                            aria-pressed={index === 0} title={`Widok od strony gracza: ${view().player.nickname}`}
                            onClick={() => setSelected((bottom() + index) % seats().length)}>
                            <span class={`flex items-center gap-1.5 rounded-full pl-1 pr-2 py-1 border text-sm font-semibold shadow-lg
                                ${active() ? "bg-brass-light text-ink border-paper" : "bg-felt-950/90 text-paper border-brass/50"}`}>
                                <Avatar avatar={view().player.avatar} seed={view().player.id || view().player.nickname} size="xs" />
                                <span class="truncate max-w-32">{view().player.nickname}</span>
                                <Show when={status()}><span class="uppercase text-[10px]">{status()}</span></Show>
                            </span>
                            <span class="spectator-hand">
                                <Show when={!props.hideHands} fallback={
                                    <Index each={Array.from({ length: count() })}>{() => <span class="card-back" />}</Index>
                                }>
                                    <For each={hand()}>{card => <CardComponent card={card} />}</For>
                                </Show>
                            </span>
                        </button>
                    );
                }}</Index>
                <div class="spectator-trick pointer-events-none absolute inset-0">
                    <TableCards
                        gameCtx={{ ...gameCtx(), cardsOnTable: sameCards(gameCtx().cardsOnTable ?? []) }}
                        playerOrder={seats().map(p => p.player.connectionId)}
                        leaderId={props.leaderId}
                        compact
                    />
                </div>
                <Show when={!props.hideHands && props.spectatorCtx.remainingDeck?.length}>
                    <div class="spectator-musik absolute top-3 left-3 text-xs text-brass-light">
                        Musik
                        <div class="flex gap-1 mt-1">
                            <For each={sameCards(props.spectatorCtx.remainingDeck!)}>{card =>
                                <CardComponent card={card} />
                            }</For>
                        </div>
                    </div>
                </Show>
            </div>
        </div>
    );
};

export default SpectatorTable;
