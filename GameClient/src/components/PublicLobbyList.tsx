import { useCallback, useEffect, useState } from "react";
import GameService from "../services/GameService";
import type { PublicLobbySummary } from "../pages/Models";
import { ParseHubExcepion, MapErrorMessage } from "../utils/ErrorParser";
import { useNotification } from "../utils/NotificationContext";
import { setCookie, userNicknameCookieName } from "../utils/Cookies";
import MusicService from "../services/MusicService";
import { FaGlobe, FaSync } from "react-icons/fa";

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

    const handleJoin = async (code: string) => {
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
        MusicService.playClick();
        setCookie(userNicknameCookieName, nickname, 30);
        try {
            await GameService.joinRoom(code, nickname);
        } catch (err) {
            const ex = ParseHubExcepion(err as Error);
            notify({
                message: "Błąd podczas dołączania do pokoju. " + MapErrorMessage(ex),
                type: "error",
            });
        }
    };

    const filteredLobbies = gameModeFilter === null
        ? lobbies
        : lobbies.filter(l => l.gameMode === gameModeFilter);

    if (!isReady) return null;

    return (
        <div className="w-full">
            <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-bold text-blue-300 flex items-center gap-2">
                    <FaGlobe /> Publiczne pokoje
                </h2>
                <button
                    onClick={() => { MusicService.playClick(); fetchLobbies(); }}
                    disabled={loading}
                    className="p-2 text-gray-400 hover:text-blue-300 transition-colors cursor-pointer disabled:opacity-50"
                    title="Odśwież"
                >
                    <FaSync className={loading ? "animate-spin" : ""} />
                </button>
            </div>

            <div className="flex gap-2 mb-3">
                <button
                    onClick={() => setGameModeFilter(null)}
                    className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${gameModeFilter === null ? "bg-blue-600 text-white" : "bg-gray-700 text-gray-300 hover:bg-gray-600"}`}
                >
                    Wszystkie
                </button>
                <button
                    onClick={() => setGameModeFilter(0)}
                    className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${gameModeFilter === 0 ? "bg-blue-600 text-white" : "bg-gray-700 text-gray-300 hover:bg-gray-600"}`}
                >
                    Siadany
                </button>
                <button
                    onClick={() => setGameModeFilter(1)}
                    className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${gameModeFilter === 1 ? "bg-blue-600 text-white" : "bg-gray-700 text-gray-300 hover:bg-gray-600"}`}
                >
                    Klasyczny
                </button>
            </div>

            {error && (
                <p className="text-red-400 text-sm text-center mb-2">{error}</p>
            )}

            {loading && lobbies.length === 0 ? (
                <p className="text-gray-400 text-sm text-center py-4">Ładowanie...</p>
            ) : filteredLobbies.length === 0 ? (
                <p className="text-gray-400 text-sm text-center py-4">Brak publicznych pokoi</p>
            ) : (
                <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                    {filteredLobbies.map((lobby) => (
                        <div
                            key={lobby.code}
                            className="flex items-center justify-between bg-neutral-800 border border-gray-700 rounded-lg px-4 py-3"
                        >
                            <div className="flex-1 min-w-0">
                                <div className="font-semibold text-white truncate">
                                    {lobby.hostNickname}
                                </div>
                                <div className="text-xs text-gray-400 mt-1 flex flex-wrap gap-x-2">
                                    <span>{lobby.gameMode === 0 ? "Siadany" : "Klasyczny"}</span>
                                    <span>{lobby.playerCount}/{lobby.maxPlayers} graczy</span>
                                    {lobby.gameMode === 0 && (
                                        <span>Drużyny: {lobby.team1Count}/{lobby.team2Count}</span>
                                    )}
                                    {lobby.allowRaise && <span>Podbijanie</span>}
                                    {lobby.unlimitedWin && <span>Ile ugrasz</span>}
                                </div>
                            </div>
                            <button
                                onClick={() => handleJoin(lobby.code)}
                                className="ml-3 px-4 py-2 bg-gradient-to-r from-green-500 to-green-700 hover:from-green-600 hover:to-green-800 text-white rounded-lg font-semibold text-sm cursor-pointer transition-all shrink-0"
                            >
                                Dołącz
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default PublicLobbyList;
