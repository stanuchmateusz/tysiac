import { createEffect, createMemo, on } from "solid-js";

/** Runs `run` now and each time one of `deps` really changes. Use `onCleanup` inside to undo it. */
export function watch(deps: () => unknown[], run: () => void) {
    const changed = createMemo(deps, undefined, {
        equals: (a, b) => a.length === b.length && a.every((value, i) => Object.is(value, b[i])),
    });
    createEffect(on(changed, run));
}
