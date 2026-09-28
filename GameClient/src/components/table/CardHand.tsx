import { useDraggable } from "@dnd-kit/core";
import type { Card } from "../../pages/Models";
import CardComponent from "../CardComponent";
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
}: {
  cards: Card[];
  onCardClick: (card: Card | null) => void;
  cardInQueue?: Card | null;
  disabled?: boolean;
  playableCards?: Map<string, boolean>;
  trumpSuit?: number | null;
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
        className={`relative touch-manipulation ${isDragging ? "z-50" : "z-10"}`}
      >
        {props.children}
      </button>
    );
  };

  return (
    <div className="w-full pb-6 sm:pb-8">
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

          return (
            <DraggableCard
              draggable={!disabled && isPlayable}
              id={shortName}
              key={shortName}
              card={card}
            >
              <div
                className={`
                  relative -ml-6 first:ml-0
                  transition-all duration-200 transform origin-bottom
                  hover:-translate-y-4 hover:scale-110 active:scale-110
                  ${disabled || !isPlayable ? "opacity-50 cursor-not-allowed" : "cursor-grab"}
                  ${cardInQueue?.shortName === shortName ? "-translate-y-4 rounded-md ring-4 ring-brass shadow-[0_0_18px_rgba(201,164,92,0.6)]" : ""}
                `}
                onDoubleClick={() => {
                  if (cardInQueue?.shortName === shortName)
                    onCardClick(null);
                  else
                    onCardClick(card);
                }}
                style={{
                  transform: `translateY(${yOffset}px) rotate(${rotation}deg)`
                }}
              >
                <CardComponent card={card} cardSizeRecord={CARD_SIZE} />
              </div>
            </DraggableCard>
          );
        })}

      </div>
    </div>
  );
}
