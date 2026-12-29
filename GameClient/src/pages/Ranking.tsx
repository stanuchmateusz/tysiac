import { createSignal, onMount } from "solid-js";
import { A } from "@solidjs/router";
import AccountService, { type RankingEntry } from "../services/AccountService";

const Ranking = () => {
    const [rows, setRows] = createSignal<RankingEntry[] | null>(null);
    const [error, setError] = createSignal<string | null>(null);

    onMount(() => {
        AccountService.getRanking()
            .then(setRows)
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Nie udało się wczytać rankingu"));
    });

    return (
        <div class="w-full flex justify-center p-3 sm:p-6">
            <article class="panel panel-framed w-full max-w-3xl px-6 sm:px-12 py-10">
                <A href="/" class="link text-sm">← Powrót</A>
                <h1 class="title text-4xl sm:text-5xl text-ink mt-4">Ranking</h1>
                <p class="text-sm text-ink-muted mt-2">Zakończone partie zalogowanych graczy.</p>
                <hr class="rule my-6" />
                {error() && <p class="text-wine">{error()}</p>}
                {rows() == null && !error() && <p class="text-ink-soft">Wczytywanie…</p>}
                {rows()?.length === 0 && <p class="text-ink-soft">Brak wyników. Dokończ partię na koncie, żeby trafić na listę.</p>}
                {rows() && rows()!.length > 0 && (
                    <div class="overflow-x-auto">
                        <table class="w-full text-sm text-left">
                            <thead class="text-ink-muted">
                                <tr>
                                    <th class="py-1 pr-3 font-medium">#</th>
                                    <th class="py-1 pr-3 font-medium">Gracz</th>
                                    <th class="py-1 pr-3 font-medium">Gry</th>
                                    <th class="py-1 pr-3 font-medium">Wygrane</th>
                                    <th class="py-1 pr-3 font-medium">Średnia</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows()!.map((row, index) => (
                                    <tr class="border-t border-white/10">
                                        <td class="py-1.5 pr-3 tabular-nums">{index + 1}</td>
                                        <td class="py-1.5 pr-3">{row.displayName}</td>
                                        <td class="py-1.5 pr-3 tabular-nums">{row.games}</td>
                                        <td class="py-1.5 pr-3 tabular-nums">{row.wins}</td>
                                        <td class="py-1.5 pr-3 tabular-nums">{row.averageScore.toFixed(0)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </article>
        </div>
    );
};

export default Ranking;
