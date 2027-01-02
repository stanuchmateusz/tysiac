import { createMemo, For, onMount, type JSX } from "solid-js";
import type { Card, GameContext } from "../../pages/Models";
import { flyToTable } from "../../utils/cardFlight";
import CardComponent, { cardSize } from "../CardComponent";

type TableCardsProps = {
    gameCtx?: GameContext | null;
    /** Connection ids of everyone at the table, in playing order, starting with who sits at the bottom. */
    playerOrder: string[];
    /** Who played the first card of the trick. */
    leaderId: string | null;
    compact?: boolean;
};

export const SLOTS: Record<number, string[]> = {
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
        // During ShowTable the turn queue still points to the last player to throw.
        if (ctx.gamePhase === 5 && current !== -1) return (current + 1) % count;
        return ctx.gamePhase === 3 && current !== -1 ? (current - ctx.cardsOnTable.length + count) % count : 0;
    };

    const place = (index: number): [x: number, y: number, rotation: number] => {
        const slots = SLOTS[props.playerOrder.length] ?? SLOTS[4];
        const distance = 90 + (props.compact ? 0 : ADDITIONAL_OFFSET[cardSize()] ?? 0);
        const places: Record<string, [x: number, y: number, rotation: number]> = {
            bottom: [0, distance, 0],
            left: [-distance, 0, 90],
            top: [0, -distance, 180],
            right: [distance, 0, -90],
        };
        return places[slots[(leaderIndex() + index) % slots.length]];
    };

    const style = (index: number): JSX.CSSProperties => {
        const [x, y, rotation] = place(index);
        return {
            position: "absolute",
            left: "50%",
            top: "50%",
            transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${rotation}deg)`,
            "z-index": 10 + index,
        };
    };

    /** What lies on the table and which card has just been thrown. Several new ones at once mean a jump, not a throw. */
    const table = createMemo<{ cards: Card[]; thrown?: Card }>((before) => {
        const cards = (props.playerOrder.length && props.gameCtx?.cardsOnTable) || [];
        const isThrow = !!before && cards.length === before.cards.length + 1;
        return { cards, thrown: isThrow ? cards[cards.length - 1] : undefined };
    });

    const TableCard = (p: { card: Card; index: number }) => {
        let element!: HTMLImageElement;
        onMount(() => {
            if (table().thrown !== p.card) return;
            const playerId = props.playerOrder[(leaderIndex() + p.index) % props.playerOrder.length];
            flyToTable(element, p.card, playerId, place(p.index)[2]);
        });
        return <CardComponent ref={element} card={p.card} style={style(p.index)} />;
    };

    return <For each={table().cards}>{(card, index) => <TableCard card={card} index={index()} />}</For>;
};
export default TableCards;
