import { createSignal, onCleanup } from "solid-js";
import type { Card } from "../pages/Models";

type Zone = { element: HTMLElement; enabled: () => boolean; onDrop: (card: Card, from: DOMRect) => void };

const zones = new Set<Zone>();
const [dragged, setDragged] = createSignal<{ card: Card; x: number; y: number } | null>(null);
const [target, setTarget] = createSignal<Zone | null>(null);

/** The card being dragged and how far it is from its place. */
export { dragged };

/** Makes an element accept cards; `onDrop` also gets where the card was let go. Returns whether a card is over it. */
export function useDropZone(enabled: () => boolean, onDrop: (card: Card, from: DOMRect) => void) {
    const [zone, setZone] = createSignal<Zone | null>(null);
    onCleanup(() => {
        const current = zone();
        if (current) zones.delete(current);
    });
    return {
        ref: (element: HTMLElement) => {
            const created = { element, enabled, onDrop };
            zones.add(created);
            setZone(created);
        },
        isOver: () => target() !== null && target() === zone(),
    };
}

/** How much two rectangles have in common, from 0 to 1. */
const overlap = (a: DOMRect, b: DOMRect) => {
    const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (width <= 0 || height <= 0) return 0;
    const common = width * height;
    return common / (a.width * a.height + b.width * b.height - common);
};

/** Handles `pointerdown` on a card. Works for mouse, pen and touch. */
export function startDrag(event: PointerEvent & { currentTarget: HTMLElement }, card: Card) {
    if (event.button !== 0 || !event.isPrimary || dragged()) return;
    const element = event.currentTarget;
    const start = element.getBoundingClientRect();
    const candidates = [...zones]
        .filter((zone) => zone.enabled())
        .map((zone) => ({ zone, rect: zone.element.getBoundingClientRect() }));
    const { pointerId, clientX, clientY } = event;

    const onMove = (move: PointerEvent) => {
        if (move.pointerId !== pointerId) return;
        const [x, y] = [move.clientX - clientX, move.clientY - clientY];
        setDragged({ card, x, y });
        const rect = new DOMRect(start.x + x, start.y + y, start.width, start.height);
        let best: Zone | null = null;
        let most = 0;
        for (const candidate of candidates) {
            const common = overlap(rect, candidate.rect);
            if (common > most) [best, most] = [candidate.zone, common];
        }
        setTarget(best);
    };
    const finish = (drop: boolean) => {
        const zone = target();
        const from = element.getBoundingClientRect();
        setTarget(null);
        setDragged(null);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("keydown", onKey);
        if (drop && zone?.enabled()) zone.onDrop(card, from);
    };
    const onUp = (up: PointerEvent) => up.pointerId === pointerId && finish(true);
    const onCancel = (cancel: PointerEvent) => cancel.pointerId === pointerId && finish(false);
    const onKey = (key: KeyboardEvent) => key.key === "Escape" && finish(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
}
