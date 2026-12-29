import { useEffect, useRef, useState } from "react";

const HINT_MS = 4000;

export function isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    return target.isContentEditable;
}

/**
 * While `sticky` is on (your turn), hints stay visible until a click, wheel or touch.
 * Otherwise a keypress shows them briefly. `pointerTick` increments on that pointer
 * use so the caller can drop keyboard selection.
 */
export function useKeyboardHints(enabled: boolean, sticky: boolean) {
    const [hintsVisible, setHintsVisible] = useState(false);
    const [pointerTick, setPointerTick] = useState(0);
    const visibleRef = useRef(false);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const dismissedRef = useRef(false);

    useEffect(() => {
        const clearTimer = () => {
            if (timerRef.current) {
                clearTimeout(timerRef.current);
                timerRef.current = null;
            }
        };

        const hide = () => {
            clearTimer();
            if (!visibleRef.current) return;
            visibleRef.current = false;
            setHintsVisible(false);
        };

        const show = (persistent: boolean) => {
            clearTimer();
            if (!visibleRef.current) {
                visibleRef.current = true;
                setHintsVisible(true);
            }
            if (!persistent) {
                timerRef.current = setTimeout(() => {
                    visibleRef.current = false;
                    setHintsVisible(false);
                }, HINT_MS);
            }
        };

        if (!enabled) {
            hide();
            return;
        }

        if (!sticky) dismissedRef.current = false;
        if (sticky && !dismissedRef.current) show(true);

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            if (isTypingTarget(event.target)) return;
            dismissedRef.current = false;
            show(sticky);
        };

        const onPointerUse = () => {
            dismissedRef.current = true;
            hide();
            setPointerTick((tick) => tick + 1);
        };

        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("mousedown", onPointerUse);
        window.addEventListener("wheel", onPointerUse, { passive: true });
        window.addEventListener("touchstart", onPointerUse, { passive: true });

        return () => {
            clearTimer();
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("mousedown", onPointerUse);
            window.removeEventListener("wheel", onPointerUse);
            window.removeEventListener("touchstart", onPointerUse);
        };
    }, [enabled, sticky]);

    return { hintsVisible, pointerTick };
}
