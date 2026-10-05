import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AdminService from "../services/AdminService";
import type { AdminGameLogList, AdminGameSummary, AdminLobbySummary, LobbyContext } from "./Models";
import {
    adminTokenCookieName,
    deleteCookie,
    getCookie,
    setCookie,
} from "../utils/Cookies";
import { FaEye, FaPlay, FaSignOutAlt, FaSync } from "react-icons/fa";
import FloatingWindow from "../components/FloatingWindow";
import AdminMatchStats, { formatMatchResult } from "../components/AdminMatchStats";
import AdminLeaderboard from "../components/AdminLeaderboard";

const POLL_INTERVAL_MS = 5000;
const PAGE_SIZES = [10, 25, 50, 100] as const;
const LOG_FILTERS = [
    { id: "finished", label: "Finished" },
    { id: "unfinished", label: "Unfinished" },
    { id: "all", label: "All" },
] as const;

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
    const [logList, setLogList] = useState<AdminGameLogList | null>(null);
    const [loading, setLoading] = useState(false);
    const [logsLoading, setLogsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selectedLobby, setSelectedLobby] = useState<LobbyContext | null>(null);
    const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(25);
    const [logPage, setLogPage] = useState(0);
    const [logFilter, setLogFilter] = useState<(typeof LOG_FILTERS)[number]["id"]>("finished");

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

    const fetchLogs = useCallback(async () => {
        if (!token || !authenticated) return;
        setLogsLoading(true);
        try {
            const list = await AdminService.listGameLogs(token);
            setLogList(list);
        } catch {
            handleAuthFailure();
        } finally {
            setLogsLoading(false);
        }
    }, [token, authenticated, handleAuthFailure]);

    const refreshAll = useCallback(async () => {
        await Promise.all([fetchData(), fetchLogs()]);
    }, [fetchData, fetchLogs]);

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
        fetchLogs();
        const interval = setInterval(fetchData, POLL_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [authenticated, token, fetchData, fetchLogs]);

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
            <div className="w-full max-w-md mx-auto p-6 text-center text-paper/70">
                Verifying...
            </div>
        );
    }

    if (!authenticated) {
        return (
            <div className="w-full max-w-md mx-auto p-6">
                <div className="panel panel-framed px-8 py-10">
                    <h1 className="title text-3xl text-ink mb-6 text-center">Admin Panel</h1>
                    <form onSubmit={handleLogin} className="flex flex-col gap-4">
                        <input
                            type="password"
                            value={tokenInput}
                            onChange={(e) => setTokenInput(e.target.value)}
                            placeholder="Admin token"
                            className="field"
                            autoComplete="off"
                        />
                        {authError && (
                            <p className="text-wine text-sm text-center">{authError}</p>
                        )}
                        <button
                            type="submit"
                            className="btn btn-primary w-full"
                        >
                            Enter
                        </button>
                    </form>
                </div>
            </div>
        );
    }

    const recordedGames = (logList?.games ?? []).filter((game) => {
        if (logFilter === "finished") return game.finished;
        if (logFilter === "unfinished") return !game.finished;
        return true;
    });
    const recordedTotal = recordedGames.length;
    const recordedPageCount = Math.max(1, Math.ceil(recordedTotal / pageSize));
    const recordedPage = Math.min(logPage, recordedPageCount - 1);

    return (
        <div className="w-full max-w-6xl mx-auto p-4 sm:p-6 flex flex-col gap-4">
            <header className="panel px-5 py-3 flex items-center justify-between">
                <h1 className="title text-2xl text-ink">Admin Panel</h1>
                <div className="flex gap-2">
                    <button
                        onClick={refreshAll}
                        disabled={loading || logsLoading}
                        className="btn btn-secondary btn-icon"
                        title="Refresh"
                    >
                        <FaSync className={loading || logsLoading ? "animate-spin" : ""} />
                    </button>
                    <button
                        onClick={handleLogout}
                        className="btn btn-secondary btn-sm"
                    >
                        <FaSignOutAlt /> Logout
                    </button>
                </div>
            </header>

            {error && <p className="text-wine-light text-sm">{error}</p>}

            <section className="panel p-5">
                <h2 className="title text-xl text-ink mb-3">
                    Waiting Lobbies ({lobbies.length})
                </h2>
                {lobbies.length === 0 ? (
                    <p className="text-ink-muted text-sm italic">No waiting lobbies</p>
                ) : (
                    <div className="overflow-x-auto rounded border border-paper-edge">
                        <table className="data-table text-left text-ink">
                            <thead>
                                <tr>
                                    <th className="px-3 py-2">Code</th>
                                    <th className="px-3 py-2">Host</th>
                                    <th className="px-3 py-2">Players</th>
                                    <th className="px-3 py-2">Mode</th>
                                    <th className="px-3 py-2">Public</th>
                                    <th className="px-3 py-2">Password</th>
                                    <th className="px-3 py-2">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {lobbies.map((lobby) => (
                                    <tr key={lobby.code}>
                                        <td className="px-3 py-2 font-mono text-felt-600">{lobby.code}</td>
                                        <td className="px-3 py-2">{lobby.hostNickname}</td>
                                        <td className="px-3 py-2">
                                            {lobby.playerCount}/{lobby.maxPlayers}
                                            <span className="text-ink-muted ml-1">
                                                ({lobby.players.map((p) => p.nickname).join(", ")})
                                            </span>
                                        </td>
                                        <td className="px-3 py-2">{lobby.gameMode === 0 ? "Siadany" : "Standard"}</td>
                                        <td className="px-3 py-2">{lobby.isPublic ? "Yes" : "No"}</td>
                                        <td className="px-3 py-2">{lobby.hasPassword ? "Yes" : "No"}</td>
                                        <td className="px-3 py-2">
                                            <button
                                                onClick={() => handleViewLobby(lobby.code)}
                                                className="link cursor-pointer"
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

            <section className="panel p-5">
                <h2 className="title text-xl text-ink mb-3">
                    Active Games ({games.length})
                </h2>
                {games.length === 0 ? (
                    <p className="text-ink-muted text-sm italic">No active games</p>
                ) : (
                    <div className="overflow-x-auto rounded border border-paper-edge">
                        <table className="data-table text-left text-ink">
                            <thead>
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
                                    <tr key={game.code}>
                                        <td className="px-3 py-2 font-mono text-felt-600">{game.code}</td>
                                        <td className="px-3 py-2">{GAME_PHASES[game.gamePhase] ?? game.gamePhase}</td>
                                        <td className="px-3 py-2">
                                            {game.playerCount}
                                            <span className="text-ink-muted ml-1">
                                                ({game.players.map((p) => p.nickname).join(", ")})
                                            </span>
                                        </td>
                                        <td className="px-3 py-2">{game.humanCount}</td>
                                        <td className="px-3 py-2">{game.disconnectedCount}</td>
                                        <td className="px-3 py-2">
                                            <Link
                                                to={`/sys/panel/spectate/${game.code}`}
                                                className="link inline-flex items-center gap-1"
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

            <section className="panel p-5">
                <h2 className="title text-xl text-ink mb-3">
                    Recorded Games ({logList?.games.length ?? 0})
                </h2>
                {logsLoading && !logList ? (
                    <p className="text-ink-muted text-sm italic">Loading logs...</p>
                ) : !logList || logList.games.length === 0 ? (
                    <p className="text-ink-muted text-sm italic">
                        {logList && !logList.loggingEnabled
                            ? "No recorded games. Trajectory logging is disabled (GAME_LOG_ENABLED)."
                            : "No recorded games yet."}
                    </p>
                ) : (
                    <>
                        {!logList.loggingEnabled && (
                            <p className="text-ink-muted text-xs mb-2">
                                Logging is currently disabled; showing files already on disk.
                            </p>
                        )}
                        <AdminMatchStats games={logList.games} />
                        <AdminLeaderboard games={logList.games} />
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                            {LOG_FILTERS.map((filter) => (
                                <button
                                    key={filter.id}
                                    type="button"
                                    className={`btn btn-sm ${logFilter === filter.id ? "btn-primary" : "btn-secondary"}`}
                                    onClick={() => {
                                        setLogFilter(filter.id);
                                        setLogPage(0);
                                    }}
                                >
                                    {filter.label}
                                </button>
                            ))}
                        </div>
                        {recordedGames.length === 0 ? (
                            <p className="text-ink-muted text-sm italic">No games in this view.</p>
                        ) : (
                        <>
                        <RecordedGamesPager
                            total={recordedTotal}
                            pageSize={pageSize}
                            page={recordedPage}
                            onPageSize={(size) => {
                                setPageSize(size);
                                setLogPage(0);
                            }}
                            onPage={setLogPage}
                        />
                        <div className="overflow-x-auto rounded border border-paper-edge">
                            <table className="data-table text-left text-ink">
                                <thead>
                                    <tr>
                                        <th className="px-3 py-2">Started</th>
                                        <th className="px-3 py-2">Code</th>
                                        <th className="px-3 py-2">Mode</th>
                                        <th className="px-3 py-2">Players</th>
                                        <th className="px-3 py-2">Status</th>
                                        <th className="px-3 py-2">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {recordedGames.slice(recordedPage * pageSize, recordedPage * pageSize + pageSize).map((game) => (
                                        <tr key={game.gameId}>
                                            <td className="px-3 py-2 whitespace-nowrap">
                                                {new Date(game.startedAt).toLocaleString()}
                                            </td>
                                            <td className="px-3 py-2 font-mono text-felt-600">{game.roomCode}</td>
                                            <td className="px-3 py-2">{game.gameMode === 0 ? "Siadany" : "Standard"}</td>
                                            <td className="px-3 py-2">
                                                {game.players.map((p) => p.nickname).join(", ") || "—"}
                                            </td>
                                            <td className="px-3 py-2 tabular-nums">
                                                {formatMatchResult(game)}
                                            </td>
                                            <td className="px-3 py-2">
                                                <Link
                                                    to={`/sys/panel/replay/${game.gameId}`}
                                                    className="link inline-flex items-center gap-1"
                                                >
                                                    <FaPlay /> Replay
                                                </Link>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <RecordedGamesPager
                            total={recordedTotal}
                            pageSize={pageSize}
                            page={recordedPage}
                            onPageSize={(size) => {
                                setPageSize(size);
                                setLogPage(0);
                            }}
                            onPage={setLogPage}
                        />
                        </>
                        )}
                    </>
                )}
            </section>

            {selectedLobby && (
                <FloatingWindow title={`Lobby ${selectedLobby.code}`} onClose={() => setSelectedLobby(null)} storageKey="admin-lobby" width={440}>
                    <div>
                        <div className="text-sm text-ink-soft space-y-2 mb-4">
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
                            className="btn btn-secondary w-full"
                        >
                            Close
                        </button>
                    </div>
                </FloatingWindow>
            )}
        </div>
    );
};

const RecordedGamesPager = ({
    total,
    pageSize,
    page,
    onPageSize,
    onPage,
}: {
    total: number;
    pageSize: (typeof PAGE_SIZES)[number];
    page: number;
    onPageSize: (size: (typeof PAGE_SIZES)[number]) => void;
    onPage: (page: number) => void;
}) => {
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const current = Math.min(page, pageCount - 1);
    const from = total === 0 ? 0 : current * pageSize + 1;
    const to = Math.min(total, (current + 1) * pageSize);

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 my-3 text-sm text-ink-soft">
            <div className="flex items-center gap-2">
                <span>Per page</span>
                {PAGE_SIZES.map((size) => (
                    <button
                        key={size}
                        type="button"
                        className={`btn btn-sm ${pageSize === size ? "btn-primary" : "btn-secondary"}`}
                        onClick={() => onPageSize(size)}
                    >
                        {size}
                    </button>
                ))}
            </div>
            <div className="flex items-center gap-2">
                <span className="tabular-nums">{from}–{to} of {total}</span>
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={current <= 0}
                    onClick={() => onPage(current - 1)}
                >
                    Prev
                </button>
                <span className="tabular-nums">{current + 1} / {pageCount}</span>
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={current >= pageCount - 1}
                    onClick={() => onPage(current + 1)}
                >
                    Next
                </button>
            </div>
        </div>
    );
};

export default Admin;
