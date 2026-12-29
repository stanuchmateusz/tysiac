import { createMemo, For, type JSX } from "solid-js";
import type { GameContext } from "../../pages/Models";
import CardComponent, { cardSize } from "../CardComponent";

type TableCardsProps = {
    gameCtx?: GameContext | null;
    /** Connection ids of everyone at the table, in playing order, starting with who sits at the bottom. */
    playerOrder: string[];
    /** Who played the first card of the trick. */
    leaderId: string | null;
};

const SLOTS: Record<number, string[]> = {
    2: ["bottom", "top"],
    3: ["bottom", "left", "right"],
    4: ["bottom", "left", "top", "right"],
};

const ADDITIONAL_OFFSET: Record<string, number> = { xs: -20, s: -10, m: 0, l: 30, xl: 40, xxl: 60, xxxl: 80 };

/** Remembers who leads the current trick: whoever is to move while the table is empty. */
export const createLeader = (gameCtx: () => GameContext | null | undefined) =>
    createMemo<string | null>((leader) => {
        const ctx = gameCtx();
        return ctx?.cardsOnTable?.length === 0 && ctx.currentPlayer ? ctx.currentPlayer.connectionId : leader;
    }, null);

const TableCards = (props: TableCardsProps) => {
    const leaderIndex = () => {
        const known = props.leaderId ? props.playerOrder.indexOf(props.leaderId) : -1;
        const ctx = props.gameCtx;
        if (known !== -1 || !ctx) return Math.max(known, 0);
        // Joined in the middle of a trick: count back from the player to move.
        const count = props.playerOrder.length;
        const current = props.playerOrder.indexOf(ctx.currentPlayer?.connectionId);
        return ctx.gamePhase === 3 && current !== -1 ? (current - ctx.cardsOnTable.length + count) % count : 0;
    };

    const style = (index: number): JSX.CSSProperties => {
        const slots = SLOTS[props.playerOrder.length] ?? SLOTS[4];
        const distance = 90 + (ADDITIONAL_OFFSET[cardSize()] ?? 0);
        const place: Record<string, [x: number, y: number, rotation: number]> = {
            bottom: [0, distance, 0],
            left: [-distance, 0, 90],
            top: [0, -distance, 180],
            right: [distance, 0, -90],
        };
        const [x, y, rotation] = place[slots[(leaderIndex() + index) % slots.length]];
        return {
            position: "absolute",
            left: "50%",
            top: "50%",
            transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${rotation}deg)`,
            "z-index": 10 + index,
        };
    };

    return (
        <For each={props.playerOrder.length ? props.gameCtx?.cardsOnTable : []}>
            {(card, index) => <CardComponent card={card} style={style(index())} />}
        </For>
    );
};
export default TableCards;
