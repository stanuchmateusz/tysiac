import { watch } from "../utils/watch";
import { createSignal, onCleanup, onMount } from "solid-js";
import { A, useNavigate } from "@solidjs/router";
import AdminService from "../services/AdminService";
import type { AdminGameLogList, AdminGameSummary, AdminLobbySummary, LobbyContext } from "./Models";
import {
    adminTokenCookieName,
    deleteCookie,
    getCookie,
    setCookie,
} from "../utils/Cookies";
import { FaEye, FaPlay, FaSignOutAlt, FaSync } from "../components/icons";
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
    const [tokenInput, setTokenInput] = createSignal("");
    const [token, setToken] = createSignal<string | null>(getCookie(adminTokenCookieName));
    const [authenticated, setAuthenticated] = createSignal(false);
    const [authChecked, setAuthChecked] = createSignal(false);
    const [authError, setAuthError] = createSignal<string | null>(null);
    const [lobbies, setLobbies] = createSignal<AdminLobbySummary[]>([]);
    const [games, setGames] = createSignal<AdminGameSummary[]>([]);
    const [logList, setLogList] = createSignal<AdminGameLogList | null>(null);
    const [loading, setLoading] = createSignal(false);
    const [logsLoading, setLogsLoading] = createSignal(false);
    const [error, setError] = createSignal<string | null>(null);
    const [selectedLobby, setSelectedLobby] = createSignal<LobbyContext | null>(null);
    const [pageSize, setPageSize] = createSignal<(typeof PAGE_SIZES)[number]>(25);
    const [logPage, setLogPage] = createSignal(0);
    const [logFilter, setLogFilter] = createSignal<(typeof LOG_FILTERS)[number]["id"]>("finished");

    const handleAuthFailure = () => {
        deleteCookie(adminTokenCookieName);
        setToken(null);
        setAuthenticated(false);
        navigate("/403", { replace: true });
    };

    const verifyToken = async (value: string) => {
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
    };

    const handleLogin = async (e: SubmitEvent) => {
        e.preventDefault();
        if (!tokenInput().trim()) return;
        setAuthError(null);
        const valid = await verifyToken(tokenInput().trim());
        if (valid) {
            setCookie(adminTokenCookieName, tokenInput().trim(), 30);
            setToken(tokenInput().trim());
        } else {
            setAuthError("Invalid token");
        }
    };

    const fetchData = async () => {
        if (!token() || !authenticated()) return;
        setLoading(true);
        setError(null);
        try {
            const [lobbyList, gameList] = await Promise.all([
                AdminService.getAllLobbies(token()!),
                AdminService.getAllGames(token()!),
            ]);
            setLobbies(lobbyList);
            setGames(gameList);
        } catch {
            handleAuthFailure();
        } finally {
            setLoading(false);
        }
    };

    const fetchLogs = async () => {
        if (!token() || !authenticated()) return;
        setLogsLoading(true);
        try {
            const list = await AdminService.listGameLogs(token()!);
            setLogList(list);
        } catch {
            handleAuthFailure();
        } finally {
            setLogsLoading(false);
        }
    };

    const refreshAll = async () => {
        await Promise.all([fetchData(), fetchLogs()]);
    };

    onMount(() => {
        const saved = getCookie(adminTokenCookieName);
        if (!saved) {
            setAuthChecked(true);
            return;
        }
        verifyToken(saved).then((valid) => {
            if (valid) setToken(saved);
            setAuthChecked(true);
        });
    });

    watch(() => [authenticated(), token()], () => {
        if (!authenticated() || !token()) return;
        fetchData();
        fetchLogs();
        const interval = setInterval(fetchData, POLL_INTERVAL_MS);
        onCleanup(() => clearInterval(interval));
    });

    const handleLogout = () => {
        deleteCookie(adminTokenCookieName);
        setToken(null);
        setAuthenticated(false);
        AdminService.stopConnection();
    };

    const handleViewLobby = async (code: string) => {
        if (!token()) return;
        try {
            const detail = await AdminService.getLobbyDetail(token()!, code);
            setSelectedLobby(detail);
        } catch {
            handleAuthFailure();
        }
    };

    const recordedGames = () => (logList()?.games ?? []).filter((game) => {
        if (logFilter() === "finished") return game.finished;
        if (logFilter() === "unfinished") return !game.finished;
        return true;
    });
    const recordedTotal = () => recordedGames().length;
    const recordedPageCount = () => Math.max(1, Math.ceil(recordedTotal() / pageSize()));
    const recordedPage = () => Math.min(logPage(), recordedPageCount() - 1);

    return <>{!authChecked() ? (
            <div class="w-full max-w-md mx-auto p-6 text-center text-paper/70">
                Verifying...
            </div>
        ) : !authenticated() ? (
            <div class="w-full max-w-md mx-auto p-6">
                <div class="panel panel-framed px-8 py-10">
                    <h1 class="title text-3xl text-ink mb-6 text-center">Admin Panel</h1>
                    <form onSubmit={handleLogin} class="flex flex-col gap-4">
                        <input
                            type="password"
                            value={tokenInput()}
                            onInput={(e) => setTokenInput(e.target.value)}
                            placeholder="Admin token"
                            class="field"
                            autocomplete="off"
                        />
                        {authError() && (
                            <p class="text-wine text-sm text-center">{authError()}</p>
                        )}
                        <button
                            type="submit"
                            class="btn btn-primary w-full"
                        >
                            Enter
                        </button>
                    </form>
                </div>
            </div>
        ) : (
        <div class="w-full max-w-6xl mx-auto p-4 sm:p-6 flex flex-col gap-4">
            <header class="panel px-5 py-3 flex items-center justify-between">
                <h1 class="title text-2xl text-ink">Admin Panel</h1>
                <div class="flex gap-2">
                    <button
                        onClick={refreshAll}
                        disabled={loading() || logsLoading()}
                        class="btn btn-secondary btn-icon"
                        title="Refresh"
                    >
                        <FaSync class={loading() || logsLoading() ? "animate-spin" : ""} />
                    </button>
                    <button
                        onClick={handleLogout}
                        class="btn btn-secondary btn-sm"
                    >
                        <FaSignOutAlt /> Logout
                    </button>
                </div>
            </header>

            {error() && <p class="text-wine-light text-sm">{error()}</p>}

            <section class="panel p-5">
                <h2 class="title text-xl text-ink mb-3">
                    Waiting Lobbies ({lobbies().length})
                </h2>
                {lobbies().length === 0 ? (
                    <p class="text-ink-muted text-sm italic">No waiting lobbies</p>
                ) : (
                    <div class="overflow-x-auto rounded border border-paper-edge">
                        <table class="data-table text-left text-ink">
                            <thead>
                                <tr>
                                    <th class="px-3 py-2">Code</th>
                                    <th class="px-3 py-2">Host</th>
                                    <th class="px-3 py-2">Players</th>
                                    <th class="px-3 py-2">Mode</th>
                                    <th class="px-3 py-2">Public</th>
                                    <th class="px-3 py-2">Password</th>
                                    <th class="px-3 py-2">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {lobbies().map((lobby) => (
                                    <tr>
                                        <td class="px-3 py-2 font-mono text-felt-600">{lobby.code}</td>
                                        <td class="px-3 py-2">{lobby.hostNickname}</td>
                                        <td class="px-3 py-2">
                                            {lobby.playerCount}/{lobby.maxPlayers}
                                            <span class="text-ink-muted ml-1">
                                                ({lobby.players.map((p) => p.nickname).join(", ")})
                                            </span>
                                        </td>
                                        <td class="px-3 py-2">{lobby.gameMode === 0 ? "Siadany" : "Standard"}</td>
                                        <td class="px-3 py-2">{lobby.isPublic ? "Yes" : "No"}</td>
                                        <td class="px-3 py-2">{lobby.hasPassword ? "Yes" : "No"}</td>
                                        <td class="px-3 py-2">
                                            <button
                                                onClick={() => handleViewLobby(lobby.code)}
                                                class="link cursor-pointer"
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

            <section class="panel p-5">
                <h2 class="title text-xl text-ink mb-3">
                    Active Games ({games().length})
                </h2>
                {games().length === 0 ? (
                    <p class="text-ink-muted text-sm italic">No active games</p>
                ) : (
                    <div class="overflow-x-auto rounded border border-paper-edge">
                        <table class="data-table text-left text-ink">
                            <thead>
                                <tr>
                                    <th class="px-3 py-2">Code</th>
                                    <th class="px-3 py-2">Phase</th>
                                    <th class="px-3 py-2">Players</th>
                                    <th class="px-3 py-2">Humans</th>
                                    <th class="px-3 py-2">DC</th>
                                    <th class="px-3 py-2">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {games().map((game) => (
                                    <tr>
                                        <td class="px-3 py-2 font-mono text-felt-600">{game.code}</td>
                                        <td class="px-3 py-2">{GAME_PHASES[game.gamePhase] ?? game.gamePhase}</td>
                                        <td class="px-3 py-2">
                                            {game.playerCount}
                                            <span class="text-ink-muted ml-1">
                                                ({game.players.map((p) => p.nickname).join(", ")})
                                            </span>
                                        </td>
                                        <td class="px-3 py-2">{game.humanCount}</td>
                                        <td class="px-3 py-2">{game.disconnectedCount}</td>
                                        <td class="px-3 py-2">
                                            <A
                                                href={`/sys/panel/spectate/${game.code}`}
                                                class="link inline-flex items-center gap-1"
                                            >
                                                <FaEye /> Spectate
                                            </A>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            <section class="panel p-5">
                <h2 class="title text-xl text-ink mb-3">
                    Recorded Games ({logList()?.games.length ?? 0})
                </h2>
                {logsLoading() && !logList() ? (
                    <p class="text-ink-muted text-sm italic">Loading logs...</p>
                ) : !logList() || logList()!.games.length === 0 ? (
                    <p class="text-ink-muted text-sm italic">
                        {logList() && !logList()!.loggingEnabled
                            ? "No recorded games. Trajectory logging is disabled (GAME_LOG_ENABLED)."
                            : "No recorded games yet."}
                    </p>
                ) : (
                    <>
                        {!logList()!.loggingEnabled && (
                            <p class="text-ink-muted text-xs mb-2">
                                Logging is currently disabled; showing files already on disk.
                            </p>
                        )}
                        <AdminMatchStats games={logList()!.games} />
                        <AdminLeaderboard games={logList()!.games} />
                        <div class="flex flex-wrap items-center gap-2 mb-1">
                            {LOG_FILTERS.map((filter) => (
                                <button
                                    type="button"
                                    class={`btn btn-sm ${logFilter() === filter.id ? "btn-primary" : "btn-secondary"}`}
                                    onClick={() => {
                                        setLogFilter(filter.id);
                                        setLogPage(0);
                                    }}
                                >
                                    {filter.label}
                                </button>
                            ))}
                        </div>
                        {recordedGames().length === 0 ? (
                            <p class="text-ink-muted text-sm italic">No games in this view.</p>
                        ) : (
                        <>
                        <RecordedGamesPager
                            total={recordedTotal()}
                            pageSize={pageSize()}
                            page={recordedPage()}
                            onPageSize={(size) => {
                                setPageSize(size);
                                setLogPage(0);
                            }}
                            onPage={setLogPage}
                        />
                        <div class="overflow-x-auto rounded border border-paper-edge">
                            <table class="data-table text-left text-ink">
                                <thead>
                                    <tr>
                                        <th class="px-3 py-2">Started</th>
                                        <th class="px-3 py-2">Code</th>
                                        <th class="px-3 py-2">Mode</th>
                                        <th class="px-3 py-2">Players</th>
                                        <th class="px-3 py-2">Status</th>
                                        <th class="px-3 py-2">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {recordedGames().slice(recordedPage() * pageSize(), recordedPage() * pageSize() + pageSize()).map((game) => (
                                        <tr>
                                            <td class="px-3 py-2 whitespace-nowrap">
                                                {new Date(game.startedAt).toLocaleString()}
                                            </td>
                                            <td class="px-3 py-2 font-mono text-felt-600">{game.roomCode}</td>
                                            <td class="px-3 py-2">{game.gameMode === 0 ? "Siadany" : "Standard"}</td>
                                            <td class="px-3 py-2">
                                                {game.players.map((p) => p.nickname).join(", ") || "—"}
                                            </td>
                                            <td class="px-3 py-2 tabular-nums">
                                                {formatMatchResult(game)}
                                            </td>
                                            <td class="px-3 py-2">
                                                <A
                                                    href={`/sys/panel/replay/${game.gameId}`}
                                                    class="link inline-flex items-center gap-1"
                                                >
                                                    <FaPlay /> Replay
                                                </A>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <RecordedGamesPager
                            total={recordedTotal()}
                            pageSize={pageSize()}
                            page={recordedPage()}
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

            {selectedLobby() && (
                <FloatingWindow title={`Lobby ${selectedLobby()!.code}`} onClose={() => setSelectedLobby(null)} storageKey="admin-lobby" width={440}>
                    <div>
                        <div class="text-sm text-ink-soft space-y-2 mb-4">
                            <p>Host: {selectedLobby()!.host.nickname}</p>
                            <p>Public: {selectedLobby()!.isPublic ? "Yes" : "No"}</p>
                            <p>Mode: {selectedLobby()!.gameSettings.gameMode === 0 ? "Siadany" : "Standard"}</p>
                            <p>Players: {selectedLobby()!.players.map((p) => p.nickname).join(", ")}</p>
                            {selectedLobby()!.gameSettings.gameMode === 0 && (
                                <>
                                    <p>Team 1: {selectedLobby()!.team1.map((p) => p.nickname).join(", ") || "—"}</p>
                                    <p>Team 2: {selectedLobby()!.team2.map((p) => p.nickname).join(", ") || "—"}</p>
                                </>
                            )}
                        </div>
                        <button
                            onClick={() => setSelectedLobby(null)}
                            class="btn btn-secondary w-full"
                        >
                            Close
                        </button>
                    </div>
                </FloatingWindow>
            )}
        </div>
    )}</>;
};

const RecordedGamesPager = (props: {
    total: number;
    pageSize: (typeof PAGE_SIZES)[number];
    page: number;
    onPageSize: (size: (typeof PAGE_SIZES)[number]) => void;
    onPage: (page: number) => void;
}) => {
    const pageCount = () => Math.max(1, Math.ceil(props.total / props.pageSize));
    const current = () => Math.min(props.page, pageCount() - 1);
    const from = () => props.total === 0 ? 0 : current() * props.pageSize + 1;
    const to = () => Math.min(props.total, (current() + 1) * props.pageSize);

    return (
        <div class="flex flex-wrap items-center justify-between gap-3 my-3 text-sm text-ink-soft">
            <div class="flex items-center gap-2">
                <span>Per page</span>
                {PAGE_SIZES.map((size) => (
                    <button
                        type="button"
                        class={`btn btn-sm ${props.pageSize === size ? "btn-primary" : "btn-secondary"}`}
                        onClick={() => props.onPageSize(size)}
                    >
                        {size}
                    </button>
                ))}
            </div>
            <div class="flex items-center gap-2">
                <span class="tabular-nums">{from()}–{to()} of {props.total}</span>
                <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    disabled={current() <= 0}
                    onClick={() => props.onPage(current() - 1)}
                >
                    Prev
                </button>
                <span class="tabular-nums">{current() + 1} / {pageCount()}</span>
                <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    disabled={current() >= pageCount() - 1}
                    onClick={() => props.onPage(current() + 1)}
                >
                    Next
                </button>
            </div>
        </div>
    );
};

export default Admin;
