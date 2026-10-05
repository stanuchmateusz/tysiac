import { useCallback, useEffect, useState } from "react";
import GameService from "../services/GameService";
import type { PublicLobbySummary } from "../pages/Models";
import { ParseHubExcepion, MapErrorMessage } from "../utils/ErrorParser";
import { useNotification } from "../utils/NotificationContext";
import { setCookie, userNicknameCookieName } from "../utils/Cookies";
import MusicService from "../services/MusicService";
import { FaSync, FaLock } from "react-icons/fa";
import PasswordPromptModal from "./PasswordPromptModal";

type PublicLobbyListProps = {
    nickname: string;
    isReady: boolean;
};

const POLL_INTERVAL_MS = 5000;

const PublicLobbyList = ({ nickname, isReady }: PublicLobbyListProps) => {
    const { notify } = useNotification();
    const [lobbies, setLobbies] = useState<PublicLobbySummary[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [gameModeFilter, setGameModeFilter] = useState<number | null>(null);
    const [passwordPrompt, setPasswordPrompt] = useState<{ code: string; hostNickname: string } | null>(null);

    const validateNickname = (value: string) =>
        value.length >= 3 &&
        value.length <= 25 &&
        /^[a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ _]+$/.test(value);

    const fetchLobbies = useCallback(async () => {
        if (!isReady) return;
        setLoading(true);
        setError(null);
        try {
            const result = await GameService.getPublicLobbies();
            setLobbies(result);
        } catch (err) {
            console.error("Błąd pobierania publicznych lobby:", err);
            setError("Nie udało się pobrać listy pokoi.");
        } finally {
            setLoading(false);
        }
    }, [isReady]);

    useEffect(() => {
        if (!isReady) return;
        fetchLobbies();
        const interval = setInterval(fetchLobbies, POLL_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [isReady, fetchLobbies]);

    const handleJoinClick = async (lobby: PublicLobbySummary) => {
        if (!validateNickname(nickname)) {
            notify({
                message: "Nieprawidłowy pseudonim. Upewnij się, że ma od 3 do 25 znaków.",
                type: "error",
            });
            return;
        }
        if (!isReady) {
            notify({ message: "Połączenie nie jest jeszcze gotowe.", type: "error" });
            return;
        }

        if (lobby.hasPassword) {
            setPasswordPrompt({ code: lobby.code, hostNickname: lobby.hostNickname });
            return;
        }

        MusicService.playClick();
        setCookie(userNicknameCookieName, nickname, 30);
        try {
            await GameService.joinRoom(lobby.code, nickname);
        } catch (err: any) {
            const ex = ParseHubExcepion(err as Error);
            if (ex === "Room requires a password") {
                setPasswordPrompt({ code: lobby.code, hostNickname: lobby.hostNickname });
                return;
            }
            notify({
                message: "Błąd podczas dołączania do pokoju. " + MapErrorMessage(ex),
                type: "error",
            });
        }
    };

    const handlePasswordSubmit = async (password: string) => {
        if (!passwordPrompt) return;
        setCookie(userNicknameCookieName, nickname, 30);
        try {
            await GameService.joinRoom(passwordPrompt.code, nickname, password);
            setPasswordPrompt(null);
        } catch (err: any) {
            const ex = ParseHubExcepion(err as Error);
            throw new Error(MapErrorMessage(ex));
        }
    };

    const filteredLobbies = gameModeFilter === null
        ? lobbies
        : lobbies.filter(l => l.gameMode === gameModeFilter);

    if (!isReady) return null;

    return (
        <div className="w-full">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <h2 className="title text-xl text-ink">Publiczne pokoje</h2>
                <div className="flex items-center gap-2">
                    <div className="seg" role="group" aria-label="Filtr trybu gry">
                        <button className="seg-item" aria-pressed={gameModeFilter === null} onClick={() => setGameModeFilter(null)}>
                            Wszystkie
                        </button>
                        <button className="seg-item" aria-pressed={gameModeFilter === 0} onClick={() => setGameModeFilter(0)}>
                            Siadany
                        </button>
                        <button className="seg-item" aria-pressed={gameModeFilter === 1} onClick={() => setGameModeFilter(1)}>
                            Klasyczny
                        </button>
                    </div>
                    <button
                        onClick={() => { MusicService.playClick(); fetchLobbies(); }}
                        disabled={loading}
                        className="btn btn-secondary btn-icon"
                        title="Odśwież"
                        aria-label="Odśwież"
                    >
                        <FaSync className={loading ? "animate-spin" : ""} size={12} />
                    </button>
                </div>
            </div>

            {error && (
                <p className="text-wine text-sm text-center mb-2">{error}</p>
            )}

            {loading && lobbies.length === 0 ? (
                <p className="text-ink-muted text-sm text-center py-5">Ładowanie…</p>
            ) : filteredLobbies.length === 0 ? (
                <p className="text-ink-muted text-sm text-center py-5 italic">Nikt jeszcze nie rozłożył kart. Załóż własny pokój.</p>
            ) : (
                <ul className="panel-section divide-y divide-paper-edge/60 max-h-64 overflow-y-auto">
                    {filteredLobbies.map((lobby) => (
                        <li key={lobby.code} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                            <div className="flex-1 min-w-0">
                                <div className="font-semibold text-ink truncate flex items-center gap-1.5">
                                    <span>{lobby.hostNickname}</span>
                                    {lobby.hasPassword && (
                                        <FaLock size={12} className="text-wine shrink-0" title="Wymagane hasło" />
                                    )}
                                </div>
                                <div className="mt-1 flex flex-wrap gap-1.5">
                                    <span className="chip">{lobby.gameMode === 0 ? "Siadany" : "Klasyczny"}</span>
                                    <span className="chip tabular-nums">{lobby.playerCount}/{lobby.maxPlayers} graczy</span>
                                    {lobby.gameMode === 0 && (
                                        <span className="chip tabular-nums">Drużyny {lobby.team1Count}/{lobby.team2Count}</span>
                                    )}
                                    {lobby.allowRaise && <span className="chip">Podbijanie</span>}
                                    {lobby.unlimitedWin && <span className="chip">Ile ugrasz</span>}
                                    {lobby.hasPassword && (
                                        <span className="chip flex items-center gap-1 border-wine/40 text-wine" title="Pokój chroniony hasłem">
                                            <FaLock size={10} /> Hasło
                                        </span>
                                    )}
                                </div>
                            </div>
                            <button onClick={() => handleJoinClick(lobby)} className="btn btn-primary btn-sm shrink-0">
                                Dołącz
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            {passwordPrompt && (
                <PasswordPromptModal
                    isOpen={true}
                    roomCode={passwordPrompt.code}
                    hostNickname={passwordPrompt.hostNickname}
                    onClose={() => setPasswordPrompt(null)}
                    onSubmit={handlePasswordSubmit}
                />
            )}
        </div>
    );
};

export default PublicLobbyList;
