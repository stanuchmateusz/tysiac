import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AccountService, { type MyMatch, type Profile } from "../services/AccountService";

const ProfilePage = () => {
    const navigate = useNavigate();
    const [profile, setProfile] = useState<Profile | null>(null);
    const [matches, setMatches] = useState<MyMatch[]>([]);
    const [name, setName] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        AccountService.getMe()
            .then((me) => {
                if (!me) {
                    navigate("/", { replace: true });
                    return;
                }
                setProfile(me);
                setName(me.displayName);
                return AccountService.getMatches().then(setMatches);
            })
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Nie udało się wczytać profilu"));
    }, [navigate]);

    const saveName = async () => {
        setBusy(true);
        setError(null);
        try {
            const updated = await AccountService.updateDisplayName(name.trim());
            setProfile(updated);
            setName(updated.displayName);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Nie udało się zapisać pseudonimu");
        } finally {
            setBusy(false);
        }
    };

    const addPasskey = async () => {
        setBusy(true);
        setError(null);
        try {
            const updated = await AccountService.addPasskey();
            setProfile(updated);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Nie udało się dodać klucza");
        } finally {
            setBusy(false);
        }
    };

    if (!profile && !error) {
        return <p className="text-ink-soft p-6">Wczytywanie…</p>;
    }

    return (
        <div className="w-full flex justify-center p-3 sm:p-6">
            <article className="panel panel-framed w-full max-w-3xl px-6 sm:px-12 py-10">
                <div className="flex justify-between items-center">
                    <Link to="/" className="link text-sm">← Powrót</Link>
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm text-wine"
                        disabled={busy}
                        onClick={async () => {
                            setBusy(true);
                            try {
                                await AccountService.logout();
                                navigate("/", { replace: true });
                            } catch (err) {
                                setError(err instanceof Error ? err.message : "Nie udało się wylogować");
                            } finally {
                                setBusy(false);
                            }
                        }}
                    >
                        Wyloguj
                    </button>
                </div>
                <h1 className="title text-4xl sm:text-5xl text-ink mt-4">Profil</h1>
                {profile && (
                    <>
                        <div className="flex flex-wrap items-end gap-3 mt-6">
                            <label className="flex flex-col gap-1 text-sm text-ink-soft">
                                Pseudonim
                                <input
                                    className="field"
                                    value={name}
                                    maxLength={25}
                                    onChange={(event) => setName(event.target.value)}
                                />
                            </label>
                            <button type="button" className="btn btn-primary btn-sm" disabled={busy || name.trim().length < 3} onClick={saveName}>
                                Zapisz
                            </button>
                            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={addPasskey}>
                                Dodaj passkey
                            </button>
                        </div>
                        <p className="text-sm text-ink-muted mt-3">
                            {profile.discordLinked ? "Połączono z Discordem." : "Brak powiązania z Discordem."}
                            {profile.hasPasskey ? " Masz zapisany klucz dostępu." : " Brak klucza dostępu."}
                        </p>
                        {profile.avatar && (
                            <img src={profile.avatar} alt="" className="mt-4 h-16 w-16 rounded-full" />
                        )}
                    </>
                )}
                {error && <p className="text-wine mt-4">{error}</p>}
                <hr className="rule my-6" />
                <h2 className="text-xl text-ink mb-3">Ostatnie partie</h2>
                {matches.length === 0 && <p className="text-ink-soft">Brak zakończonych partii na tym koncie.</p>}
                <ul className="flex flex-col gap-3">
                    {matches.map((match) => (
                        <li key={match.gameId} className="text-sm text-ink-soft border-t border-white/10 pt-3">
                            <div className="flex flex-wrap justify-between gap-2">
                                <span className="text-ink">{match.won ? "Wygrana" : "Przegrana"} · {match.finalScore} pkt</span>
                                <span>{new Date(match.endedAt).toLocaleString()}</span>
                            </div>
                            <div className="mt-1">
                                {match.gameMode} · {match.seats.map((seat) => seat.nickname).join(", ")}
                            </div>
                        </li>
                    ))}
                </ul>
            </article>
        </div>
    );
};

export default ProfilePage;
