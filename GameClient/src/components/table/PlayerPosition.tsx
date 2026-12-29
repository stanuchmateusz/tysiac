import type { Card, Player } from "../../pages/Models";
import React from "react";
import { cardSizeCookieName, getCookie } from "../../utils/Cookies";
import { useDroppable } from "@dnd-kit/core";
import { DnDTypes } from "../../utils/DndTypes";
import CardComponent from "../CardComponent";
import Avatar from "../Avatar";
import Kbd from "../Kbd";

export interface PlayerPositionProps {
    player?: Player,
    position: string,
    cardCount?: number,
    cards?: Card[],
    cardDirection?: "normal" | "left" | "right" | "none",
    highlightGold?: boolean,
    hasPassed?: boolean,
    isTakeWinner?: boolean,
    isDropTargetActive?: boolean;
    hintKey?: string;
}

const PlayerPosition: React.FC<PlayerPositionProps> = ({
    player,
    position,
    cardCount = 0,
    cards,
    cardDirection = "none",
    highlightGold,
    isTakeWinner,
    hasPassed,
    isDropTargetActive,
    hintKey,
}) => {
    const { active, isOver, setNodeRef } = useDroppable({
        id: DnDTypes.TABLE_PLAYER + player?.connectionId,
        disabled: !isDropTargetActive,
        data: {
            player: player
        }
    });

    if (!player) return null;

    let cardStyle = "";
    if (cardDirection === "left") cardStyle = "rotate-[-90deg]";
    if (cardDirection === "right") cardStyle = "rotate-[90deg]";

    let cardRowClass = "flex gap-0.25";
    if (cardDirection === "left") cardRowClass += " flex-col-reverse";
    if (cardDirection === "right") cardRowClass += " flex-col";

    let playerInfoClass = "flex items-center gap-2 rounded-full pl-1 pr-3 py-1 transition-all duration-150 border font-semibold text-sm cursor-default ";

    if (highlightGold) {
        playerInfoClass += "bg-felt-950/85 text-brass-light border-brass shadow-[0_0_0_3px_rgba(201,164,92,0.25),0_0_18px_rgba(201,164,92,0.35)]";
    } else if (hasPassed) {
        playerInfoClass += "bg-felt-950/70 text-paper/60 border-wine-light/70";
    } else if (isTakeWinner) {
        playerInfoClass += "bg-felt-950/85 text-paper border-felt-400 shadow-[0_0_0_3px_rgba(58,122,90,0.4)]";
    } else {
        playerInfoClass += "bg-felt-950/70 text-paper border-brass/30";
    }

    const dropZoneClasses = isOver && isDropTargetActive
        ? "border-brass bg-brass/15"
        : isDropTargetActive
            ? "border-brass/40 border-dashed"
            : "border-transparent";

    const cardSize = getCookie(cardSizeCookieName) || "m";

    const cardSizeClasses: Record<string, string> = {
        "xs": "min-w-[100px] min-h-[130px]",
        "s": "min-w-[120px] min-h-[150px]",
        "m": "min-w-[140px] min-h-[170px]",
        "l": "min-w-[160px] min-h-[200px]",
        "xl": "min-w-[180px] min-h-[230px]",
        "xxl": "min-w-[200px] min-h-[260px]",
        "xxxl": "min-w-[220px] min-h-[290px]"
    };

    return (
        <div
            className={`absolute ${position} ${cardSizeClasses[cardSize] || cardSizeClasses["m"]} flex flex-col items-center p-2 rounded-xl border-2 transition-all duration-150 ${dropZoneClasses}`}
            ref={setNodeRef}
            style={{
                pointerEvents: isDropTargetActive ? "auto" : "none",
                zIndex: isDropTargetActive ? 30 : "auto"
            }}
        >
            <div className="flex flex-row items-center gap-1 mb-2">
                {hintKey && <Kbd>{hintKey}</Kbd>}
                <div className={playerInfoClass}>
                    <Avatar avatar={player.avatar} seed={player.id || player.nickname} size="sm" />
                    <span className="max-w-[9rem] truncate">{player.nickname}</span>
                    {hasPassed && (
                        <span className="px-1.5 py-0.5 rounded bg-wine text-paper text-[0.65rem] font-bold tracking-wider">PAS</span>
                    )}
                </div>
            </div>
            <div className={cardRowClass}>
                {cards && cards.length > 0
                    ? cards.map((card, idx) => (
                        <div key={card.shortName + idx} className={cardStyle}>
                            <CardComponent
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
                        </div>
                    ))
                    : Array.from({ length: cardCount }).map((_, idx) => (
                        <div
                            key={idx}
                            className={`card-back w-10 h-14 ${cardStyle} transition-all duration-150`}
                        />
                    ))}
            </div>
            {active && isDropTargetActive && (
                <div className="absolute inset-0 flex items-end justify-center pb-2 text-paper text-xs font-semibold pointer-events-none bg-brass/10 rounded-xl">
                    Upuść kartę
                </div>
            )}
        </div>
    );
};

export default PlayerPosition;
