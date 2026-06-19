import type { Card, Player } from "../../pages/Models";
import React from "react";
import { cardSizeCookieName, getCookie } from "../../utils/Cookies";
import { useDroppable } from "@dnd-kit/core";
import { DnDTypes } from "../../utils/DndTypes";
import CardComponent from "../CardComponent";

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
    isDropTargetActive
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

    let playerInfoClass = "rounded-full md:px-3 sm:px-4 py-2 transition-all duration-150 border font-medium ";

    if (highlightGold) {
        playerInfoClass += "backdrop-blur-md bg-amber-500/35 text-amber-100 border-amber-300/80 shadow-[0_0_16px_rgba(251,191,36,0.35)] animate-pulse font-bold";
    } else if (hasPassed) {
        playerInfoClass += "backdrop-blur-md bg-slate-700/45 text-slate-200 border-rose-300/70";
    } else if (isTakeWinner) {
        playerInfoClass += "backdrop-blur-md bg-emerald-600/35 text-emerald-100 border-emerald-300/80 shadow-[0_0_14px_rgba(16,185,129,0.3)]";
    } else {
        playerInfoClass += "backdrop-blur-md bg-slate-800/45 text-slate-100 border-slate-300/35";
    }
    playerInfoClass += " cursor-default";

    const dropZoneClasses = isOver && isDropTargetActive
        ? "border-green-500 bg-green-700/30 backdrop-blur-sm"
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
            className={`absolute ${position} ${cardSizeClasses[cardSize] || cardSizeClasses["m"]} flex flex-col items-center p-2 rounded-xl transition-all duration-150 ${dropZoneClasses} hover:scale-[1.03]`}
            ref={setNodeRef}
            style={{
                pointerEvents: isDropTargetActive ? "auto" : "none",
                zIndex: isDropTargetActive ? 30 : "auto"
            }}
        >
            <div className="flex flex-row items-center gap-1 mb-2">
                <div className={playerInfoClass}>
                    {player.nickname}
                    {hasPassed && (
                        <span className="ml-2 px-2 py-0.5 rounded-full bg-red-400 text-white text-xs font-bold shadow">PASS</span>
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
                            className={`w-10 h-14 bg-gradient-to-br from-blue-900 to-blue-700 border-2 border-blue-700 rounded-lg shadow-lg ${cardStyle} transition-all duration-150`}
                        />
                    ))}
            </div>
            {active && isDropTargetActive && (
                <div className="absolute inset-0 flex items-center justify-center text-white/80 text-xs pointer-events-none bg-green-700/40 rounded-xl animate-pulse">
                    Upuść kartę
                </div>
            )}
        </div>
    );
};

export default PlayerPosition;
