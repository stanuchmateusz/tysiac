import { Show } from "solid-js";
import type { Card } from "../../pages/Models";
import { dragged, useDropZone } from "../../utils/drag";

const TableCardsDropZone = (props: { allowDropping: boolean; onDrop: (card: Card, from: DOMRect) => void }) => {
    const zone = useDropZone(() => props.allowDropping, (card, from) => props.onDrop(card, from));
    const active = () => !!dragged() && props.allowDropping;

    return (
        <div
            ref={zone.ref}
            class={`absolute inset-0 m-auto w-1/2 h-1/2 border-2 border-dashed rounded-2xl transition-all duration-150 ${active() ? "border-brass/70 bg-brass/10" : "border-transparent"}`}
            style={{ "z-index": 5 /* Below the cards on the table */ }}
        >
            <Show when={active()}>
                <span class="flex items-center justify-center h-full text-paper/70 text-sm font-semibold">Upuść tutaj</span>
            </Show>
        </div>
    );
};
export default TableCardsDropZone;
