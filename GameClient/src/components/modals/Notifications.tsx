import { For } from "solid-js";
import { notifications } from "../../utils/notifications";

const ACCENTS = { error: "border-l-wine", success: "border-l-felt-500", info: "border-l-navy" };

export default function Notifications() {
    return (
        <div class="fixed top-4 right-4 z-[1000] flex flex-col gap-2 max-w-sm pointer-events-none">
            <For each={notifications()}>
                {(n) => (
                    <div role="status" class={`panel animate-fade-in px-4 py-2.5 text-sm border-l-4 ${ACCENTS[n.type ?? "info"]}`}>
                        {n.message}
                    </div>
                )}
            </For>
        </div>
    );
}
