import { useDraggable } from "@dnd-kit/core";
import type { Card } from "../../pages/Models";
import CardComponent from "../CardComponent";
import Kbd from "../Kbd";
import { cardSortCookieName, getCookie } from "../../utils/Cookies";
import { parseCardSort, sortHand } from "../../utils/CardUtils";

const CARD_SIZE: Record<string, string> = {
  xs: "w-16 h-24",
  s: "w-18 h-26",
  m: "w-20 h-28",
  l: "w-24 h-34",
  xl: "w-30 h-42",
  xxl: "w-36 h-50",
  xxxl: "w-40 h-56",
};

export default function CardHand({
  cards,
  onCardClick,
  cardInQueue,
  disabled = false,
  playableCards,
  trumpSuit,
  selectedShortName = null,
  hintsVisible = false,
  confirmHint = false,
  statusHint,
}: {
  cards: Card[];
  onCardClick: (card: Card | null) => void;
  cardInQueue?: Card | null;
  disabled?: boolean;
  playableCards?: Map<string, boolean>;
  trumpSuit?: number | null;
  selectedShortName?: string | null;
  hintsVisible?: boolean;
  confirmHint?: boolean;
  statusHint?: string;
}) {
  const cardSort = parseCardSort(getCookie(cardSortCookieName));
  const sortedCards = sortHand(cards, cardSort, trumpSuit);
  const DraggableCard = (props: any) => {
    const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
      id: props.id,
      disabled: props.draggable ? false : true,
      data: { card: props.card },
    });

    const style = transform
      ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
      : undefined;

    return (
      <button
        ref={setNodeRef}
        style={style}
        {...listeners}
        {...attributes}
        type="button"
        data-hand-card=""
        aria-pressed={props.selected || undefined}
        className={`relative touch-manipulation ${isDragging ? "z-50" : props.selected ? "z-20" : "z-10"}`}
      >
        {props.children}
      </button>
    );
  };

  const navigableCount = sortedCards.filter((card) =>
    confirmHint ? playableCards?.get(card.shortName) : true
  ).length;
  const showArrows = hintsVisible && navigableCount > 0;

  return (
    <div className="relative w-full pb-6 sm:pb-8">
      {(showArrows || statusHint) && (
        <div className="pointer-events-none absolute left-1/2 top-0 z-30 flex -translate-x-1/2 -translate-y-[calc(100%+3rem)] flex-col items-center gap-1.5">
          {statusHint && (
            <div className="hud whitespace-nowrap px-3 py-1 text-sm">{statusHint}</div>
          )}
          {showArrows && (
            <div className="flex gap-1">
              <Kbd>←</Kbd>
              <Kbd>→</Kbd>
            </div>
          )}
        </div>
      )}
      <div
        className="
          flex justify-center items-end
          px-2 sm:px-0
        "
      >
        {sortedCards.map((card, idx) => {
          const shortName = card.shortName;
          const isPlayable = playableCards?.get(shortName);

          const middle = (sortedCards.length - 1) / 2;
          const angleStep = 15 / (sortedCards.length || 1);
          const rotation = (idx - middle) * angleStep;
          const yOffset = Math.pow(idx - middle, 2) * 2;
          const highlighted = selectedShortName === shortName || cardInQueue?.shortName === shortName;
          const dimmed = (disabled || !isPlayable) && !highlighted;
          const lift = highlighted ? -16 : 0;
          const showEnter = hintsVisible && confirmHint && selectedShortName === shortName && !!isPlayable;

          return (
            <DraggableCard
              draggable={!disabled && isPlayable}
              id={shortName}
              key={shortName}
              card={card}
              selected={selectedShortName === shortName}
            >
              <div className="relative -ml-6 first:ml-0">
                {showEnter && (
                  <span className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-5 -translate-x-1/2">
                    <Kbd>Enter</Kbd>
                  </span>
                )}
                <div
                  className={`
                    relative
                    transition-all duration-200 transform origin-bottom
                    hover:scale-110 active:scale-110
                    ${dimmed ? "opacity-50 cursor-not-allowed" : !isPlayable || disabled ? "cursor-not-allowed" : "cursor-grab"}
                    ${highlighted ? "rounded-md ring-4 ring-brass shadow-[0_0_18px_rgba(201,164,92,0.6)]" : ""}
                  `}
                  onDoubleClick={() => {
                    if (cardInQueue?.shortName === shortName)
                      onCardClick(null);
                    else
                      onCardClick(card);
                  }}
                  style={{
                    transform: `translateY(${yOffset + lift}px) rotate(${rotation}deg)`
                  }}
                >
                  <CardComponent card={card} cardSizeRecord={CARD_SIZE} />
                </div>
              </div>
            </DraggableCard>
          );
        })}

      </div>
    </div>
  );
}
