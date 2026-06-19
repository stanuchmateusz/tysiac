import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AdminService from "../services/AdminService";
import type { AdminGameSummary, AdminLobbySummary, LobbyContext } from "./Models";
import {
    adminTokenCookieName,
    deleteCookie,
    getCookie,
    setCookie,
} from "../utils/Cookies";
import { FaEye, FaSignOutAlt, FaSync } from "react-icons/fa";

const POLL_INTERVAL_MS = 5000;

const GAME_PHASES: Record<number, string> = {
    0: "Start",
    1: "Auction",
    2: "Distribution",
    3: "Playing",
    4: "Game Over",
    5: "Show Table",
    6: "Increase Bet",
};

const Admin = () => {
    const navigate = useNavigate();
    const [tokenInput, setTokenInput] = useState("");
    const [token, setToken] = useState<string | null>(() => getCookie(adminTokenCookieName));
    const [authenticated, setAuthenticated] = useState(false);
    const [authChecked, setAuthChecked] = useState(false);
    const [authError, setAuthError] = useState<string | null>(null);
    const [lobbies, setLobbies] = useState<AdminLobbySummary[]>([]);
    const [games, setGames] = useState<AdminGameSummary[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selectedLobby, setSelectedLobby] = useState<LobbyContext | null>(null);

    const handleAuthFailure = useCallback(() => {
        deleteCookie(adminTokenCookieName);
        setToken(null);
        setAuthenticated(false);
        navigate("/403", { replace: true });
    }, [navigate]);

    const verifyToken = useCallback(async (value: string) => {
        try {
            await AdminService.startConnection();
            const valid = await AdminService.validateToken(value);
            if (!valid) {
                handleAuthFailure();
                return false;
            }
            setAuthenticated(true);
            setAuthError(null);
            return true;
        } catch {
            handleAuthFailure();
            return false;
        }
    }, [handleAuthFailure]);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!tokenInput.trim()) return;
        setAuthError(null);
        const valid = await verifyToken(tokenInput.trim());
        if (valid) {
            setCookie(adminTokenCookieName, tokenInput.trim(), 30);
            setToken(tokenInput.trim());
        } else {
            setAuthError("Invalid token");
        }
    };

    const fetchData = useCallback(async () => {
        if (!token || !authenticated) return;
        setLoading(true);
        setError(null);
        try {
            const [lobbyList, gameList] = await Promise.all([
                AdminService.getAllLobbies(token),
                AdminService.getAllGames(token),
            ]);
            setLobbies(lobbyList);
            setGames(gameList);
        } catch {
            handleAuthFailure();
        } finally {
            setLoading(false);
        }
    }, [token, authenticated, handleAuthFailure]);

    useEffect(() => {
        const saved = getCookie(adminTokenCookieName);
        if (!saved) {
            setAuthChecked(true);
            return;
        }
        verifyToken(saved).then((valid) => {
            if (valid) setToken(saved);
            setAuthChecked(true);
        });
    }, [verifyToken]);

    useEffect(() => {
        if (!authenticated || !token) return;
        fetchData();
        const interval = setInterval(fetchData, POLL_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [authenticated, token, fetchData]);

    const handleLogout = () => {
        deleteCookie(adminTokenCookieName);
        setToken(null);
        setAuthenticated(false);
        AdminService.stopConnection();
    };

    const handleViewLobby = async (code: string) => {
        if (!token) return;
        try {
            const detail = await AdminService.getLobbyDetail(token, code);
            setSelectedLobby(detail);
        } catch {
            handleAuthFailure();
        }
    };

    if (!authChecked) {
        return (
            <div className="w-full max-w-md mx-auto p-6 text-center text-gray-400">
                Verifying...
            </div>
        );
    }

    if (!authenticated) {
        return (
            <div className="w-full max-w-md mx-auto p-6">
                <div className="bg-gray-800/90 rounded-2xl shadow-2xl px-8 py-10 border border-gray-700">
                    <h1 className="text-2xl font-bold text-blue-300 mb-6 text-center">Admin Panel</h1>
                    <form onSubmit={handleLogin} className="flex flex-col gap-4">
                        <input
                            type="password"
                            value={tokenInput}
                            onChange={(e) => setTokenInput(e.target.value)}
                            placeholder="Admin token"
                            className="w-full px-4 py-3 rounded-lg bg-neutral-900 border border-gray-600 text-white focus:outline-none focus:border-blue-500"
                            autoComplete="off"
                        />
                        {authError && (
                            <p className="text-red-400 text-sm text-center">{authError}</p>
                        )}
                        <button
                            type="submit"
                            className="w-full py-3 bg-gradient-to-r from-blue-500 to-blue-700 hover:from-blue-600 hover:to-blue-800 text-white rounded-lg font-semibold cursor-pointer transition-all"
                        >
                            Enter
                        </button>
                    </form>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full max-w-5xl mx-auto p-4 sm:p-6">
            <div className="flex items-center justify-between mb-6">
                <h1 className="text-2xl font-bold text-blue-300">Admin Panel</h1>
                <div className="flex gap-2">
                    <button
                        onClick={fetchData}
                        disabled={loading}
                        className="p-2 text-gray-400 hover:text-blue-300 transition-colors cursor-pointer disabled:opacity-50"
                        title="Refresh"
                    >
                        <FaSync className={loading ? "animate-spin" : ""} />
                    </button>
                    <button
                        onClick={handleLogout}
                        className="flex items-center gap-2 px-4 py-2 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded-lg text-sm cursor-pointer transition-colors"
                    >
                        <FaSignOutAlt /> Logout
                    </button>
                </div>
            </div>

            {error && <p className="text-red-400 text-sm mb-4">{error}</p>}

            <section className="mb-8">
                <h2 className="text-lg font-semibold text-white mb-3">
                    Waiting Lobbies ({lobbies.length})
                </h2>
                {lobbies.length === 0 ? (
                    <p className="text-gray-400 text-sm">No waiting lobbies</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left text-gray-300">
                            <thead className="text-xs uppercase bg-gray-800 text-gray-400">
                                <tr>
                                    <th className="px-3 py-2">Code</th>
                                    <th className="px-3 py-2">Host</th>
                                    <th className="px-3 py-2">Players</th>
                                    <th className="px-3 py-2">Mode</th>
                                    <th className="px-3 py-2">Public</th>
                                    <th className="px-3 py-2">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {lobbies.map((lobby) => (
                                    <tr key={lobby.code} className="border-b border-gray-700 hover:bg-gray-800/50">
                                        <td className="px-3 py-2 font-mono text-blue-300">{lobby.code}</td>
                                        <td className="px-3 py-2">{lobby.hostNickname}</td>
                                        <td className="px-3 py-2">
                                            {lobby.playerCount}/{lobby.maxPlayers}
                                            <span className="text-gray-500 ml-1">
                                                ({lobby.players.map((p) => p.nickname).join(", ")})
                                            </span>
                                        </td>
                                        <td className="px-3 py-2">{lobby.gameMode === 0 ? "Siadany" : "Standard"}</td>
                                        <td className="px-3 py-2">{lobby.isPublic ? "Yes" : "No"}</td>
                                        <td className="px-3 py-2">
                                            <button
                                                onClick={() => handleViewLobby(lobby.code)}
                                                className="text-blue-400 hover:text-blue-300 cursor-pointer"
                                            >
                                                View
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            <section>
                <h2 className="text-lg font-semibold text-white mb-3">
                    Active Games ({games.length})
                </h2>
                {games.length === 0 ? (
                    <p className="text-gray-400 text-sm">No active games</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left text-gray-300">
                            <thead className="text-xs uppercase bg-gray-800 text-gray-400">
                                <tr>
                                    <th className="px-3 py-2">Code</th>
                                    <th className="px-3 py-2">Phase</th>
                                    <th className="px-3 py-2">Players</th>
                                    <th className="px-3 py-2">Humans</th>
                                    <th className="px-3 py-2">DC</th>
                                    <th className="px-3 py-2">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {games.map((game) => (
                                    <tr key={game.code} className="border-b border-gray-700 hover:bg-gray-800/50">
                                        <td className="px-3 py-2 font-mono text-blue-300">{game.code}</td>
                                        <td className="px-3 py-2">{GAME_PHASES[game.gamePhase] ?? game.gamePhase}</td>
                                        <td className="px-3 py-2">
                                            {game.playerCount}
                                            <span className="text-gray-500 ml-1">
                                                ({game.players.map((p) => p.nickname).join(", ")})
                                            </span>
                                        </td>
                                        <td className="px-3 py-2">{game.humanCount}</td>
                                        <td className="px-3 py-2">{game.disconnectedCount}</td>
                                        <td className="px-3 py-2">
                                            <Link
                                                to={`/sys/panel/spectate/${game.code}`}
                                                className="inline-flex items-center gap-1 text-green-400 hover:text-green-300"
                                            >
                                                <FaEye /> Spectate
                                            </Link>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {selectedLobby && (
                <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
                    <div className="bg-gray-800 rounded-xl border border-gray-600 p-6 max-w-lg w-full max-h-[80vh] overflow-y-auto">
                        <h3 className="text-lg font-bold text-white mb-4">
                            Lobby {selectedLobby.code}
                        </h3>
                        <div className="text-sm text-gray-300 space-y-2 mb-4">
                            <p>Host: {selectedLobby.host.nickname}</p>
                            <p>Public: {selectedLobby.isPublic ? "Yes" : "No"}</p>
                            <p>Mode: {selectedLobby.gameSettings.gameMode === 0 ? "Siadany" : "Standard"}</p>
                            <p>Players: {selectedLobby.players.map((p) => p.nickname).join(", ")}</p>
                            {selectedLobby.gameSettings.gameMode === 0 && (
                                <>
                                    <p>Team 1: {selectedLobby.team1.map((p) => p.nickname).join(", ") || "—"}</p>
                                    <p>Team 2: {selectedLobby.team2.map((p) => p.nickname).join(", ") || "—"}</p>
                                </>
                            )}
                        </div>
                        <button
                            onClick={() => setSelectedLobby(null)}
                            className="w-full py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg cursor-pointer"
                        >
                            Close
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Admin;
