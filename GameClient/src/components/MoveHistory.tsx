import { createSignal, For, Show } from "solid-js";
import type { AdminMove, AdminSpectatorPlayerView } from "../pages/Models";
import FloatingWindow from "./FloatingWindow";

export default function MoveHistory(props: { moves: AdminMove[]; players: AdminSpectatorPlayerView[] }) {
    const [open, setOpen] = createSignal(false);
    const name = (seat: number) => props.players[seat]?.player.nickname ?? `#${seat + 1}`;
    const label = (action: string) => {
        const [kind, value, target] = action.split(":");
        switch (kind) {
            case "bid": return `Licytacja · ${value}`;
            case "pass": return "Pas";
            case "give": return `${value} → ${name(Number(target))}`;
            case "play": return `Zagranie · ${value}`;
            default: return action;
        }
    };
    return <>
        <button class="btn btn-sm btn-secondary ml-3" onClick={() => setOpen(!open())}>
            Historia i AI ({props.moves.length})
        </button>
        <Show when={open()}>
            <FloatingWindow title="Historia ruchów" width={370} anchor="top-right" onClose={() => setOpen(false)}>
                <ol class="max-h-[60dvh] overflow-y-auto divide-y divide-paper-edge text-left text-sm text-ink">
                    <For each={[...props.moves].reverse()} fallback={<li>Brak ruchów</li>}>{move =>
                        <li class="py-2">
                            <div class="text-xs text-ink-muted">Runda {move.round + 1} · {name(move.seat)} {move.bot && "· Bot"}</div>
                            <b>{label(move.action)}</b>
                            <Show when={move.bot}>
                                <details>
                                    <summary class="cursor-pointer text-felt-600">
                                        {move.options.some(([, score]) => score !== null)
                                            ? "Oceny modelu (logity)" : "Reguły · bez ocen liczbowych"}
                                    </summary>
                                    <For each={[...move.options].sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))}>{([action, score]) =>
                                        <div class="flex justify-between tabular-nums" classList={{ "font-bold": action === move.action }}>
                                            <span>{action === move.action && "✓ "}{label(action)}</span>
                                            <span>{score?.toFixed(3)}</span>
                                        </div>
                                    }</For>
                                </details>
                            </Show>
                        </li>
                    }</For>
                </ol>
            </FloatingWindow>
        </Show>
    </>;
}
