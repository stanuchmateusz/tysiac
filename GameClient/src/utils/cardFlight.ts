import type { Card } from "../pages/Models";

const FLIGHT_MS = 450;

/** Where our own card was when we played it. The server puts it on the table a moment later. */
let played: { shortName: string; from: DOMRect } | null = null;

export const rememberPlayed = (card: Card, from = handRect(card)) => {
    played = from ? { shortName: card.shortName, from } : null;
};

const handRect = (card: Card) =>
    document.querySelector(`[data-hand-card="${card.shortName}"]`)?.getBoundingClientRect();

const seatRect = (connectionId: string | undefined) =>
    connectionId === undefined
        ? undefined
        : document.querySelector(`[data-seat="${CSS.escape(connectionId)}"]`)?.getBoundingClientRect();

/** Moves a card that just appeared on the table from the player who threw it to its place. */
export function flyToTable(element: HTMLElement, card: Card, playerId: string | undefined, rotation: number) {
    const own = played?.shortName === card.shortName ? played.from : undefined;
    if (own) played = null;
    const from = own ?? seatRect(playerId);
    const table = element.offsetParent;
    if (!from || !(table instanceof HTMLElement)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const area = table.getBoundingClientRect();
    // Inside a Discord Activity the whole table is scaled down.
    const zoom = area.width / table.offsetWidth || 1;
    const x = (from.x + from.width / 2 - area.x - area.width / 2) / zoom;
    const y = (from.y + from.height / 2 - area.y - area.height / 2) / zoom;
    // Our card starts exactly as it looked. Cards of others start small, like their backs, and turn a little.
    const scale = own ? own.height / zoom / element.offsetHeight : 0.6;
    const turn = own ? rotation : rotation - 30;
    element.animate(
        [{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${turn}deg) scale(${scale})` }, {}],
        { duration: FLIGHT_MS, easing: "cubic-bezier(0.3, 0.5, 0.3, 1)" },
    );
}
