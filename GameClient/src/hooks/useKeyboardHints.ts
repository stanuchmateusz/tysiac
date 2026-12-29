import { createSignal, onCleanup } from "solid-js";
import { watch } from "../utils/watch";

const HINT_MS = 4000;

export function isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable;
}

/**
 * While `sticky` is on (your turn), hints stay visible until a click, wheel or touch.
 * Otherwise a keypress shows them briefly. `onPointerUse` runs on that pointer use, so the
 * caller can drop its keyboard selection.
 */
export function useKeyboardHints(enabled: () => boolean, sticky: () => boolean, onPointerUse: () => void) {
    const [hintsVisible, setHintsVisible] = createSignal(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dismissed = false;

    const hide = () => {
        clearTimeout(timer);
        setHintsVisible(false);
    };
    const show = (persistent: boolean) => {
        clearTimeout(timer);
        setHintsVisible(true);
        if (!persistent) timer = setTimeout(hide, HINT_MS);
    };

    watch(() => [enabled(), sticky()], () => {
        if (!enabled()) return hide();
        if (!sticky()) dismissed = false;
        else if (!dismissed) show(true);

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
            dismissed = false;
            show(sticky());
        };
        const onPointer = () => {
            dismissed = true;
            hide();
            onPointerUse();
        };
        const passive = { passive: true };
        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("mousedown", onPointer);
        window.addEventListener("wheel", onPointer, passive);
        window.addEventListener("touchstart", onPointer, passive);
        onCleanup(() => {
            clearTimeout(timer);
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("mousedown", onPointer);
            window.removeEventListener("wheel", onPointer);
            window.removeEventListener("touchstart", onPointer);
        });
    });

    return hintsVisible;
}
