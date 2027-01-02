import { createMemo, createSignal, For } from "solid-js";
import { A } from "@solidjs/router";
import type { AdminGameSummary } from "../pages/Models";
import { GAME_PHASES } from "./table/SpectatorTable";
import { notify } from "../utils/notifications";

function elapsed(seconds: number | null) {
    if (seconds === null) return "—";
    const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
    return parts.map(part => String(part).padStart(2, "0")).join(":");
}

export default function ActiveGames(props: {
    games: AdminGameSummary[];
    close: (game: AdminGameSummary) => Promise<void>;
}) {
    const [activity, setActivity] = createSignal("");
    const [mode, setMode] = createSignal("");
    const [bots, setBots] = createSignal("");
    const [closing, setClosing] = createSignal("");
    const filtered = createMemo(() => props.games.filter(game =>
        (!mode() || mode() === String(game.gameMode)) &&
        (!bots() || (bots() === "yes") === game.players.some(player => player.isBot)) &&
        (!activity() || (activity() === "idle") === (game.idleSeconds >= 300))
    ));
    const close = async (game: AdminGameSummary) => {
        if (closing() || !confirm(`Zamknąć stół ${game.code}? Gracze i widzowie opuszczą stół. Nie będzie można wznowić gry.`)) return;
        setClosing(game.gameId);
        try {
            await props.close(game);
            notify({ message: `Zamknięto stół ${game.code}.`, type: "success" });
        } catch {
            notify({ message: "Nie udało się zamknąć stołu. Odśwież listę.", type: "error" });
        } finally {
            setClosing("");
        }
    };
    return <>
        <h2 class="title text-xl text-ink mb-3">Stoły ({filtered().length}/{props.games.length})</h2>
        <div class="flex flex-wrap gap-2 text-sm text-ink mb-3">
            <select class="border border-paper-edge rounded p-2" aria-label="Aktywność" onChange={e => setActivity(e.currentTarget.value)}>
                <option value="">Dowolna aktywność</option>
                <option value="active">Ruch w ciągu 5 minut</option>
                <option value="idle">Bez ruchu od 5 minut</option>
            </select>
            <select class="border border-paper-edge rounded p-2" aria-label="Tryb" onChange={e => setMode(e.currentTarget.value)}>
                <option value="">Wszystkie tryby</option>
                <option value="0">Siadany</option><option value="1">Standard</option>
            </select>
            <select class="border border-paper-edge rounded p-2" aria-label="Boty" onChange={e => setBots(e.currentTarget.value)}>
                <option value="">Dowolny skład</option>
                <option value="yes">Z botami</option><option value="no">Bez botów</option>
            </select>
        </div>
        <div class="overflow-x-auto rounded border border-paper-edge">
            <table class="data-table text-left text-ink">
                <thead><tr>
                    <For each={["Stół", "Faza", "Gracze", "Ludzie", "Offline", "Widzowie", "Czas gry", "Od ruchu", "Akcje"]}>
                        {title => <th class="p-2 whitespace-nowrap">{title}</th>}
                    </For>
                </tr></thead>
                <tbody>
                    <For each={filtered()} fallback={<tr><td class="p-3" colSpan={9}>Brak stołów spełniających kryteria.</td></tr>}>{game =>
                        <tr>
                            <td class="p-2"><b>{game.code}</b><div>{game.gameMode === 0 ? "Siadany" : "Standard"}</div></td>
                            <td class="p-2">{GAME_PHASES[game.gamePhase]}</td>
                            <td class="p-2">{game.players.map(p => p.nickname + (p.isBot ? " (bot)" : "")).join(", ")}</td>
                            <td class="p-2">{game.humanCount}</td>
                            <td class="p-2">{game.disconnectedCount}</td>
                            <td class="p-2">{game.spectators}</td>
                            <td class="p-2 tabular-nums">{elapsed(game.durationSeconds)}</td>
                            <td class="p-2 tabular-nums" classList={{ "text-wine": game.idleSeconds >= 300 }}>{elapsed(game.idleSeconds)}</td>
                            <td class="p-2 whitespace-nowrap">
                                <A class="link mr-3" href={`/sys/panel/spectate/${game.code}`}>Podgląd</A>
                                <button class="btn btn-sm btn-danger" disabled={!!closing()} onClick={() => close(game)}>Zamknij</button>
                            </td>
                        </tr>
                    }</For>
                </tbody>
            </table>
        </div>
    </>;
}
