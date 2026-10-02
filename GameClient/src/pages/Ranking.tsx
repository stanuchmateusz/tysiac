import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AccountService, { type RankingEntry } from "../services/AccountService";

const Ranking = () => {
    const [rows, setRows] = useState<RankingEntry[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        AccountService.getRanking()
            .then(setRows)
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Nie udało się wczytać rankingu"));
    }, []);

    return (
        <div className="w-full flex justify-center p-3 sm:p-6">
            <article className="panel panel-framed w-full max-w-3xl px-6 sm:px-12 py-10">
                <Link to="/" className="link text-sm">← Powrót</Link>
                <h1 className="title text-4xl sm:text-5xl text-ink mt-4">Ranking</h1>
                <p className="text-sm text-ink-muted mt-2">Zakończone partie zalogowanych graczy.</p>
                <hr className="rule my-6" />
                {error && <p className="text-wine">{error}</p>}
                {rows == null && !error && <p className="text-ink-soft">Wczytywanie…</p>}
                {rows?.length === 0 && <p className="text-ink-soft">Brak wyników. Dokończ partię na koncie, żeby trafić na listę.</p>}
                {rows && rows.length > 0 && (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                            <thead className="text-ink-muted">
                                <tr>
                                    <th className="py-1 pr-3 font-medium">#</th>
                                    <th className="py-1 pr-3 font-medium">Gracz</th>
                                    <th className="py-1 pr-3 font-medium">Gry</th>
                                    <th className="py-1 pr-3 font-medium">Wygrane</th>
                                    <th className="py-1 pr-3 font-medium">Średnia</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((row, index) => (
                                    <tr key={row.userId} className="border-t border-white/10">
                                        <td className="py-1.5 pr-3 tabular-nums">{index + 1}</td>
                                        <td className="py-1.5 pr-3">{row.displayName}</td>
                                        <td className="py-1.5 pr-3 tabular-nums">{row.games}</td>
                                        <td className="py-1.5 pr-3 tabular-nums">{row.wins}</td>
                                        <td className="py-1.5 pr-3 tabular-nums">{row.averageScore.toFixed(0)}</td>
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
