import { watch } from "../utils/watch";
import { createSignal, onCleanup } from "solid-js";
import GameService from "../services/GameService";
import type { PublicLobbySummary } from "../pages/Models";
import { ParseHubExcepion, MapErrorMessage } from "../utils/ErrorParser";
import { notify } from "../utils/notifications";
import { setCookie, userNicknameCookieName } from "../utils/Cookies";
import MusicService from "../services/MusicService";
import { FaSync, FaLock } from "./icons";
import PasswordPromptModal from "./PasswordPromptModal";

type PublicLobbyListProps = {
    nickname: string;
    isReady: boolean;
};

const POLL_INTERVAL_MS = 5000;

const PublicLobbyList = (props: PublicLobbyListProps) => {
    const [lobbies, setLobbies] = createSignal<PublicLobbySummary[]>([]);
    const [loading, setLoading] = createSignal(false);
    const [error, setError] = createSignal<string | null>(null);
    const [gameModeFilter, setGameModeFilter] = createSignal<number | null>(null);
    const [passwordPrompt, setPasswordPrompt] = createSignal<{ code: string; hostNickname: string } | null>(null);

    const validateNickname = (value: string) =>
        value.length >= 3 &&
        value.length <= 25 &&
        /^[a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ _]+$/.test(value);

    const fetchLobbies = async () => {
        if (!props.isReady) return;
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
    };

    watch(() => [props.isReady], () => {
        if (!props.isReady) return;
        fetchLobbies();
        const interval = setInterval(fetchLobbies, POLL_INTERVAL_MS);
        onCleanup(() => clearInterval(interval));
    });

    const handleJoinClick = async (lobby: PublicLobbySummary) => {
        if (!validateNickname(props.nickname)) {
            notify({
                message: "Nieprawidłowy pseudonim. Upewnij się, że ma od 3 do 25 znaków.",
                type: "error",
            });
            return;
        }
        if (!props.isReady) {
            notify({ message: "Połączenie nie jest jeszcze gotowe.", type: "error" });
            return;
        }

        if (lobby.hasPassword) {
            setPasswordPrompt({ code: lobby.code, hostNickname: lobby.hostNickname });
            return;
        }

        MusicService.playClick();
        setCookie(userNicknameCookieName, props.nickname, 30);
        try {
            await GameService.joinRoom(lobby.code, props.nickname);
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
        if (!passwordPrompt()) return;
        setCookie(userNicknameCookieName, props.nickname, 30);
        try {
            await GameService.joinRoom(passwordPrompt()!.code, props.nickname, password);
            setPasswordPrompt(null);
        } catch (err: any) {
            const ex = ParseHubExcepion(err as Error);
            throw new Error(MapErrorMessage(ex));
        }
    };

    const filteredLobbies = () => gameModeFilter() === null
        ? lobbies()
        : lobbies().filter(l => l.gameMode === gameModeFilter());

    return <>{!props.isReady ? null : (
        <div class="w-full">
            <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
                <h2 class="title text-xl text-ink">Publiczne pokoje</h2>
                <div class="flex items-center gap-2">
                    <div class="seg" role="group" aria-label="Filtr trybu gry">
                        <button class="seg-item" aria-pressed={gameModeFilter() === null} onClick={() => setGameModeFilter(null)}>
                            Wszystkie
                        </button>
                        <button class="seg-item" aria-pressed={gameModeFilter() === 0} onClick={() => setGameModeFilter(0)}>
                            Siadany
                        </button>
                        <button class="seg-item" aria-pressed={gameModeFilter() === 1} onClick={() => setGameModeFilter(1)}>
                            Klasyczny
                        </button>
                    </div>
                    <button
                        onClick={() => { MusicService.playClick(); fetchLobbies(); }}
                        disabled={loading()}
                        class="btn btn-secondary btn-icon"
                        title="Odśwież"
                        aria-label="Odśwież"
                    >
                        <FaSync class={loading() ? "animate-spin" : ""} size={12} />
                    </button>
                </div>
            </div>

            {error() && (
                <p class="text-wine text-sm text-center mb-2">{error()}</p>
            )}

            {loading() && lobbies().length === 0 ? (
                <p class="text-ink-muted text-sm text-center py-5">Ładowanie…</p>
            ) : filteredLobbies().length === 0 ? (
                <p class="text-ink-muted text-sm text-center py-5 italic">Nikt jeszcze nie rozłożył kart. Załóż własny pokój.</p>
            ) : (
                <ul class="panel-section divide-y divide-paper-edge/60 max-h-64 overflow-y-auto">
                    {filteredLobbies().map((lobby) => (
                        <li class="flex items-center justify-between gap-3 px-3.5 py-2.5">
                            <div class="flex-1 min-w-0">
                                <div class="font-semibold text-ink truncate flex items-center gap-1.5">
                                    <span>{lobby.hostNickname}</span>
                                    {lobby.hasPassword && (
                                        <FaLock size={12} class="text-wine shrink-0" title="Wymagane hasło" />
                                    )}
                                </div>
                                <div class="mt-1 flex flex-wrap gap-1.5">
                                    <span class="chip">{lobby.gameMode === 0 ? "Siadany" : "Klasyczny"}</span>
                                    <span class="chip tabular-nums">{lobby.playerCount}/{lobby.maxPlayers} graczy</span>
                                    {lobby.gameMode === 0 && (
                                        <span class="chip tabular-nums">Drużyny {lobby.team1Count}/{lobby.team2Count}</span>
                                    )}
                                    {lobby.allowRaise && <span class="chip">Podbijanie</span>}
                                    {lobby.unlimitedWin && <span class="chip">Ile ugrasz</span>}
                                    {lobby.hasPassword && (
                                        <span class="chip flex items-center gap-1 border-wine/40 text-wine" title="Pokój chroniony hasłem">
                                            <FaLock size={10} /> Hasło
                                        </span>
                                    )}
                                </div>
                            </div>
                            <button onClick={() => handleJoinClick(lobby)} class="btn btn-primary btn-sm shrink-0">
                                Dołącz
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            {passwordPrompt() && (
                <PasswordPromptModal
                    isOpen={true}
                    roomCode={passwordPrompt()!.code}
                    hostNickname={passwordPrompt()!.hostNickname}
                    onClose={() => setPasswordPrompt(null)}
                    onSubmit={handlePasswordSubmit}
                />
            )}
        </div>
    )}</>;
};

export default PublicLobbyList;
