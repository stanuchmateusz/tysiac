import { createMemo, For, Show } from "solid-js";
import type { Card } from "../../pages/Models";
import CardComponent from "../CardComponent";
import Kbd from "../Kbd";
import { cardSortCookieName, getCookie } from "../../utils/Cookies";
import { parseCardSort, sortHand } from "../../utils/CardUtils";
import { dragged, startDrag } from "../../utils/drag";

const CARD_SIZE: Record<string, string> = {
    xs: "w-16 h-24",
    s: "w-18 h-26",
    m: "w-20 h-28",
    l: "w-24 h-34",
    xl: "w-30 h-42",
    xxl: "w-36 h-50",
    xxxl: "w-40 h-56",
};

type CardHandProps = {
    cards: Card[];
    onCardClick: (card: Card | null) => void;
    cardInQueue?: Card | null;
    disabled: boolean;
    playableCards: Map<string, boolean>;
    trumpSuit?: number | null;
    selectedShortName?: string | null;
    hintsVisible: boolean;
    confirmHint: boolean;
    statusHint?: string;
};

export default function CardHand(props: CardHandProps) {
    const sortedCards = createMemo(() =>
        sortHand(props.cards, parseCardSort(getCookie(cardSortCookieName)), props.trumpSuit));
    const isPlayable = (card: Card) => !!props.playableCards.get(card.shortName);
    const showArrows = () => props.hintsVisible && sortedCards().some((card) => !props.confirmHint || isPlayable(card));

    const HandCard = (p: { card: Card; index: number }) => {
        const shortName = p.card.shortName;
        const canDrag = () => !props.disabled && isPlayable(p.card);
        const drag = () => (dragged()?.card.shortName === shortName ? dragged() : null);
        const selected = () => props.selectedShortName === shortName;
        const queued = () => props.cardInQueue?.shortName === shortName;
        const highlighted = () => selected() || queued();
        const transform = () => {
            const fromMiddle = p.index - (sortedCards().length - 1) / 2;
            const y = fromMiddle ** 2 * 2 - (highlighted() ? 16 : 0);
            return `translateY(${y}px) rotate(${(fromMiddle * 15) / sortedCards().length}deg)`;
        };
        const look = () => {
            if (canDrag()) return "cursor-grab";
            return highlighted() ? "cursor-not-allowed" : "opacity-50 cursor-not-allowed";
        };

        return (
            <button
                type="button"
                data-hand-card={shortName}
                aria-pressed={selected() || undefined}
                onPointerDown={(e) => canDrag() && startDrag(e, p.card)}
                class={`relative touch-manipulation ${drag() ? "z-50" : selected() ? "z-20" : "z-10"}`}
                style={{
                    transform: drag() ? `translate3d(${drag()!.x}px, ${drag()!.y}px, 0)` : undefined,
                    // Otherwise a finger would scroll the page instead of moving the card.
                    "touch-action": canDrag() ? "none" : undefined,
                }}
            >
                <Show when={props.hintsVisible && props.confirmHint && selected() && isPlayable(p.card)}>
                    <span class="pointer-events-none absolute bottom-full left-1/2 z-30 mb-5 -translate-x-1/2">
                        <Kbd>Enter</Kbd>
                    </span>
                </Show>
                <div
                    class={`relative transition-all duration-200 transform origin-bottom hover:scale-110 active:scale-110 ${look()} ${highlighted() ? "rounded-md ring-4 ring-brass shadow-[0_0_18px_rgba(201,164,92,0.6)]" : ""}`}
                    onDblClick={() => props.onCardClick(queued() ? null : p.card)}
                    style={{ transform: transform() }}
                >
                    <CardComponent card={p.card} cardSizeRecord={CARD_SIZE} />
                </div>
            </button>
        );
    };

    return (
        <div class="relative w-full pb-6 sm:pb-8">
            <Show when={showArrows() || props.statusHint}>
                <div class="pointer-events-none absolute left-1/2 top-0 z-30 flex -translate-x-1/2 -translate-y-[calc(100%+3rem)] flex-col items-center gap-1.5">
                    <Show when={props.statusHint}>
                        <div class="hud whitespace-nowrap px-3 py-1 text-sm">{props.statusHint}</div>
                    </Show>
                    <Show when={showArrows()}>
                        <div class="flex gap-1">
                            <Kbd>←</Kbd>
                            <Kbd>→</Kbd>
                        </div>
                    </Show>
                </div>
            </Show>
            <div class="flex justify-center items-end px-2 sm:px-0">
                <For each={sortedCards()}>{(card, index) => <HandCard card={card} index={index()} />}</For>
            </div>
        </div>
    );
}
