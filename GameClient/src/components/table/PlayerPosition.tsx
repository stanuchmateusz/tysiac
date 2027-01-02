import { For, Index, Show } from "solid-js";
import type { Card, Player } from "../../pages/Models";
import { dragged, useDropZone } from "../../utils/drag";
import CardComponent, { cardSize, SMALL_CARD_SIZE } from "../CardComponent";
import Avatar from "../Avatar";
import Kbd from "../Kbd";

export interface PlayerPositionProps {
    player: Player;
    position: string;
    cardCount?: number;
    cards?: Card[];
    cardDirection?: "normal" | "left" | "right";
    highlightGold?: boolean;
    hasPassed?: boolean;
    isTakeWinner?: boolean;
    isDropTargetActive?: boolean;
    onDrop?: (card: Card) => void;
    hintKey?: string;
}

const AREA: Record<string, string> = {
    xs: "min-w-[100px] min-h-[130px]",
    s: "min-w-[120px] min-h-[150px]",
    m: "min-w-[140px] min-h-[170px]",
    l: "min-w-[160px] min-h-[200px]",
    xl: "min-w-[180px] min-h-[230px]",
    xxl: "min-w-[200px] min-h-[260px]",
    xxxl: "min-w-[220px] min-h-[290px]",
};

const CARD_ROTATION = { normal: "", left: "rotate-[-90deg]", right: "rotate-[90deg]" };
const ROW_DIRECTION = { normal: "gap-0.25", left: "flex-col-reverse", right: "flex-col" };

const PlayerPosition = (props: PlayerPositionProps) => {
    const zone = useDropZone(() => !!props.isDropTargetActive, (card) => props.onDrop?.(card));
    const direction = () => props.cardDirection ?? "normal";

    // A quarter turn leaves the 14-unit layout height intact. Trim 2 units per edge to match the visible 10.
    const backLayout = () => direction() === "normal" ? "" : `-my-2 ${CARD_ROTATION[direction()]}`;

    const infoClass = () => {
        if (props.highlightGold) return "bg-felt-950/85 text-brass-light border-brass shadow-[0_0_0_3px_rgba(201,164,92,0.25),0_0_18px_rgba(201,164,92,0.35)]";
        if (props.hasPassed) return "bg-felt-950/70 text-paper/60 border-wine-light/70";
        if (props.isTakeWinner) return "bg-felt-950/85 text-paper border-felt-400 shadow-[0_0_0_3px_rgba(58,122,90,0.4)]";
        return "bg-felt-950/70 text-paper border-brass/30";
    };
    const zoneClass = () => {
        if (!props.isDropTargetActive) return "border-transparent";
        return zone.isOver() ? "border-brass bg-brass/15" : "border-brass/40 border-dashed";
    };

    return (
        <div
            class={`absolute ${props.position} ${AREA[cardSize()] || AREA["m"]} flex flex-col items-center p-2 rounded-xl border-2 transition-all duration-150 ${zoneClass()}`}
            ref={zone.ref}
            data-seat={props.player.connectionId}
            style={{
                "pointer-events": props.isDropTargetActive ? "auto" : "none",
                "z-index": props.isDropTargetActive ? 30 : "auto",
            }}
        >
            <div class="flex flex-row items-center gap-1 mb-2">
                <Show when={props.hintKey}><Kbd>{props.hintKey}</Kbd></Show>
                <div class={`flex items-center gap-2 rounded-full pl-1 pr-3 py-1 transition-all duration-150 border font-semibold text-sm cursor-default ${infoClass()}`}>
                    <Avatar avatar={props.player.avatar} seed={props.player.id || props.player.nickname} size="sm" />
                    <span class="max-w-[9rem] truncate">{props.player.nickname}</span>
                    <Show when={props.hasPassed}>
                        <span class="px-1.5 py-0.5 rounded bg-wine text-paper text-[0.65rem] font-bold tracking-wider">PAS</span>
                    </Show>
                </div>
            </div>
            <div class={`flex ${ROW_DIRECTION[direction()]}`}>
                <Show
                    when={props.cards?.length}
                    fallback={
                        <Index each={Array.from({ length: props.cardCount ?? 0 })}>
                            {() => <div class={`card-back w-10 h-14 ${backLayout()} transition-all duration-150`} />}
                        </Index>
                    }
                >
                    <For each={props.cards}>
                        {(card) => (
                            <div class={CARD_ROTATION[direction()]}>
                                <CardComponent card={card} cardSizeRecord={SMALL_CARD_SIZE} />
                            </div>
                        )}
                    </For>
                </Show>
            </div>
            <Show when={dragged() && props.isDropTargetActive}>
                <div class="absolute inset-0 flex items-end justify-center pb-2 text-paper text-xs font-semibold pointer-events-none bg-brass/10 rounded-xl">
                    Upuść kartę
                </div>
            </Show>
        </div>
    );
};

export default PlayerPosition;
