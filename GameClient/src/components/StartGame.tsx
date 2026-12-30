import { watch } from "../utils/watch";
import { createMemo, createSignal, onCleanup, onMount } from "solid-js";
import GameService from "../services/GameService";
import { ParseHubExcepion, MapErrorMessage } from "../utils/ErrorParser";
import { useNavigate } from "@solidjs/router";
import { getCookie, setCookie, userIdCookieName, userNicknameCookieName } from "../utils/Cookies";
import { notify } from "../utils/notifications";
import MusicService from "../services/MusicService";
import DiscordActivityService from "../services/DiscordActivityService";
import { useDiscordLayout } from "../hooks/useDiscordLayout";
import { getSelectedAvatar, setSelectedAvatar } from "../utils/Avatars";
import Avatar from "./Avatar";
import AvatarPicker from "./AvatarPicker";
import { FaLock } from "./icons";
import PasswordPromptModal from "./PasswordPromptModal";

const StartGame = (props: {
    code: string | undefined;
    nickname?: string;
    onNicknameChange?: (nickname: string) => void;
    onReadyChange?: (ready: boolean) => void;
}) => {
    const [nickname, setNickname] = createSignal(props.nickname ?? (getCookie(userNicknameCookieName) || ""));
    const [roomCode, setRoomCode] = createSignal(props.code ?? "");
    const [isPublic, setIsPublic] = createSignal(true);
    const [requirePassword, setRequirePassword] = createSignal(false);
    const [password, setPassword] = createSignal("");
    const [passwordPromptRoom, setPasswordPromptRoom] = createSignal<string | null>(null);
    const [isReady, setIsReady] = createSignal(false);
    const [connectionError, setConnectionError] = createSignal<string | null>(null);
    const discord = useDiscordLayout();
    const avatar = createMemo(getSelectedAvatar);
    const [showAvatarPicker, setShowAvatarPicker] = createSignal(false);

    const navigate = useNavigate();

    const updateReady = (ready: boolean) => {
        setIsReady(ready);
        props.onReadyChange?.(ready);
    };

    const updateNickname = (value: string) => {
        setNickname(value);
        props.onNicknameChange?.(value);
    };

    watch(() => [props.nickname], () => {
        if (props.nickname !== undefined && props.nickname !== nickname()) {
            setNickname(props.nickname);
        }
    });

    const joinDiscordLobby = async (discordName?: string) => {
        const channelId = await DiscordActivityService.getChannelId();
        if (!channelId) return;
        const name = nickname().trim() || discordName || getCookie(userNicknameCookieName) || "";
        if (validateNickname(name)) {
            await GameService.joinDiscordChannelLobby(channelId, name);
        } else {
            notify({ message: "Ustaw pseudonim (3–25 znaków), aby dołączyć do lobby Discord.", type: "error" });
        }
    };

    onMount(() => {
        const initializeConnection = async () => {
            let discordUser: Awaited<ReturnType<typeof DiscordActivityService.initialize>> = null;

            try {
                if (DiscordActivityService.isAvailable()) {
                    discordUser = await DiscordActivityService.initialize();
                }
            } catch (error) {
                console.error("Discord Activity init failed:", error);
                if (DiscordActivityService.isEmbedded()) {
                    setConnectionError("Nie udało się zainicjalizować Discord Activity. Spróbuj ponownie.");
                    updateReady(false);
                    return;
                }
            }

            const preferredUserId = discordUser?.id ?? DiscordActivityService.getUserId() ?? undefined;
            if (preferredUserId) setCookie(userIdCookieName, preferredUserId, 30);
            if (discordUser?.username && nickname().trim().length === 0) {
                updateNickname(discordUser.username);
                setCookie(userNicknameCookieName, discordUser.username, 30);
            }

            try {
                if (GameService.getConnectionState() === "Disconnected") GameService.initConnection(preferredUserId);
                // Set up before connecting: the server may send us back to our game at once.
                GameService.connection?.off("ReconnectState");
                GameService.connection?.on("ReconnectState", (code: string) => navigate("/game/" + code, { replace: true }));
                GameService.onLobbyCreated((code) => navigate(`/lobby/${code}`));
                GameService.onLobbyJoined((code) => navigate(`/lobby/${code}`));
                await GameService.startConnection();
                updateReady(true);
                if (DiscordActivityService.isEmbedded()) await joinDiscordLobby(discordUser?.username);
            } catch (error) {
                console.error("Connection init failed:", error);
                setConnectionError("Błąd podczas nawiązywania połączenia z serwerem. Sprawdź połączenie internetowe i spróbuj ponownie.");
                updateReady(false);
            }
        };

        initializeConnection();
        onCleanup(() => {
            GameService.offRoomCreated();
            GameService.offRoomJoined();
        });
    });

    const handleHostGame = async () => {

        if (!validateNickname(nickname())) {
            notify({
                message: "Nieprawidłowy pseudonim. Upewnij się, że ma od 3 do 20 znaków i zawiera tylko litery, cyfry lub podkreślenia.",
                type: "error"
            });
            return;
        }
        if (requirePassword() && !password().trim()) {
            notify({
                message: "Wprowadź hasło do pokoju lub odznacz opcję zabezpieczenia hasłem.",
                type: "error"
            });
            return;
        }
        if (requirePassword() && password().trim().length > 32) {
            notify({
                message: "Hasło może mieć maksymalnie 32 znaki.",
                type: "error"
            });
            return;
        }
        if (!isReady()) {
            console.warn("Połączenie nie jest jeszcze gotowe.");
            setConnectionError("Połączenie nie jest jeszcze gotowe.")
            return;
        }
        MusicService.playClick()
        setCookie(userNicknameCookieName, nickname(), 30);
        GameService.createRoom(nickname(), isPublic(), requirePassword() ? password().trim() : undefined)
            .catch((err: Error) => {
                const ex = ParseHubExcepion(err);
                console.error("Błąd podczas tworzenia pokoju:", ex);
                notify({
                    message: "Błąd podczas tworzenia pokoju. " + MapErrorMessage(ex),
                    type: "error"
                });
            });

    }

    const handleJoinGame = async () => {

        if (!validateNickname(nickname())) {
            notify({
                message: "Nieprawidłowy pseudonim. Upewnij się, że ma od 3 do 20 znaków i zawiera tylko litery, cyfry lub podkreślenia.",
                type: "error"
            });
            return;
        }
        if (!validateRoomCode(roomCode())) {
            notify({
                message: "Nieprawidłowy kod pokoju. Upewnij się, że ma 8 znaków i zawiera tylko wielkie litery i cyfry.",
                type: "error"
            });
            return;
        }
        if (!isReady()) {
            console.warn("Połączenie nie jest jeszcze gotowe.");
            notify({
                message: "Połączenie nie jest jeszcze gotowe.",
                type: "error"
            });
            return;
        }
        MusicService.playClick()
        setCookie(userNicknameCookieName, nickname(), 30);
        GameService.joinRoom(roomCode(), nickname())
            .catch((err: Error) => {
                const ex = ParseHubExcepion(err);
                if (ex === "Room requires a password") {
                    setPasswordPromptRoom(roomCode());
                    return;
                }

                console.error("Błąd podczas dołączania do pokoju:", ex);
                notify({
                    message: "Błąd podczas dołączania do pokoju. " + MapErrorMessage(ex),
                    type: "error"
                });
            });
    }

    const handlePasswordSubmit = async (enteredPassword: string) => {
        if (!passwordPromptRoom()) return;
        setCookie(userNicknameCookieName, nickname(), 30);
        try {
            await GameService.joinRoom(passwordPromptRoom()!, nickname(), enteredPassword);
            setPasswordPromptRoom(null);
        } catch (err: any) {
            const ex = ParseHubExcepion(err as Error);
            throw new Error(MapErrorMessage(ex));
        }
    };
    const validateNickname = (nickname: string) => {
        return nickname.length >= 3 &&
            nickname.length <= 25 &&
            /^[a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ _]+$/.test(nickname);
    }

    const validateRoomCode = (roomCode: string) => {
        return roomCode.length === 8 && /^[A-Z0-9]{8}$/.test(roomCode);
    }

    return (
        <div class="flex flex-col w-full gap-4">
            {connectionError() && (
                <div class="dialog-backdrop z-[200]">
                    <div class="panel panel-framed px-8 py-9 flex flex-col items-center max-w-sm w-full animate-fade-in">
                        <div class="eyebrow text-wine mb-1">Brak połączenia</div>
                        <h2 class="title text-2xl text-ink mb-3">Błąd połączenia</h2>
                        <p class="text-ink-soft mb-6 text-center">{connectionError()}</p>
                        <button class="btn btn-primary" onClick={() => window.location.reload()}>
                            Spróbuj ponownie
                        </button>
                    </div>
                </div>
            )}

            <div>
                <label for="nickname" class="eyebrow block mb-1.5">Gracz</label>
                <div class="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={() => setShowAvatarPicker(v => !v)}
                        class={`rounded-full cursor-pointer transition-shadow ${showAvatarPicker() ? "ring-2 ring-felt-600 ring-offset-2 ring-offset-paper" : "hover:ring-2 hover:ring-paper-edge hover:ring-offset-2 hover:ring-offset-paper"}`}
                        title="Zmień awatar"
                        aria-label="Zmień awatar"
                        aria-expanded={showAvatarPicker()}
                    >
                        <Avatar avatar={avatar()} seed={avatar()} size="lg" />
                    </button>
                    <input
                        id="nickname"
                        type="text"
                        name="nickname"
                        maxlength={20}
                        pattern="[a-zA-Z0-9_]{3,20}"
                        required
                        placeholder="Twój pseudonim"
                        class="field text-lg"
                        value={nickname()}
                        onInput={e => updateNickname(e.target.value)}
                    />
                </div>
                {showAvatarPicker() && (
                    <div class="panel-section p-3 mt-3 animate-fade-in">
                        <div class="flex items-center justify-between mb-2">
                            <span class="text-sm font-semibold text-ink">Wybierz awatar</span>
                            <button type="button" class="text-xs link cursor-pointer" onClick={() => setShowAvatarPicker(false)}>
                                Gotowe
                            </button>
                        </div>
                        <AvatarPicker value={avatar()} onChange={setSelectedAvatar} />
                    </div>
                )}
            </div>

            {!discord.isEmbedded() && (
            <>
            <div class="flex flex-col gap-2.5">
                <button class="btn btn-primary btn-lg w-full" onClick={handleHostGame}>
                    Załóż pokój
                </button>
                <div class="flex flex-col gap-2">
                    <label class="flex items-center gap-2.5 text-sm text-ink-soft cursor-pointer select-none self-start">
                        <input
                            type="checkbox"
                            class="check"
                            checked={isPublic()}
                            onChange={e => setIsPublic(e.target.checked)}
                        />
                        <span class="leading-snug">Pokój widoczny na liście publicznej</span>
                    </label>
                    <label class="flex items-center gap-2.5 text-sm text-ink-soft cursor-pointer select-none self-start">
                        <input
                            type="checkbox"
                            class="check"
                            checked={requirePassword()}
                            onChange={e => {
                                setRequirePassword(e.target.checked);
                                if (!e.target.checked) setPassword("");
                            }}
                        />
                        <span class="leading-snug flex items-center gap-1.5">
                            <FaLock size={11} class={requirePassword() ? "text-wine" : "text-ink-muted"} />
                            Zabezpiecz pokój hasłem
                        </span>
                    </label>
                    {requirePassword() && (
                        <div class="animate-fade-in pl-6">
                            <input
                                type="password"
                                maxlength={32}
                                placeholder="Wpisz hasło do pokoju"
                                class="field text-sm w-full"
                                value={password()}
                                onInput={e => setPassword(e.target.value)}
                                autofocus
                            />
                        </div>
                    )}
                </div>
            </div>

            <div class="flex items-center gap-3" aria-hidden>
                <hr class="rule flex-1" />
                <span class="eyebrow">lub dołącz kodem</span>
                <hr class="rule flex-1" />
            </div>

            <div class="flex flex-col sm:flex-row gap-3 w-full">
                <input
                    type="text"
                    maxlength={8}
                    pattern="[A-Z0-9]{8}"
                    placeholder="Kod pokoju"
                    aria-label="Kod pokoju"
                    class="field flex-1 min-w-0 font-mono tracking-widest uppercase"
                    value={roomCode()}
                    onInput={e => setRoomCode(e.target.value.toUpperCase())}
                />
                <button class="btn btn-secondary w-full sm:w-auto sm:min-w-[8rem]" onClick={handleJoinGame}>
                    Dołącz
                </button>
            </div>
            </>
            )}

            {passwordPromptRoom() && (
                <PasswordPromptModal
                    isOpen={true}
                    roomCode={passwordPromptRoom()!}
                    onClose={() => setPasswordPromptRoom(null)}
                    onSubmit={handlePasswordSubmit}
                />
            )}

            <div class={`flex items-center justify-center gap-2 text-xs font-semibold select-none ${isReady() && !connectionError() ? 'text-ink-muted' : 'text-wine animate-pulse'}`}>
                <span class={`inline-block w-2 h-2 rounded-full ${isReady() && !connectionError() ? 'bg-felt-500' : 'bg-wine'}`} />
                {isReady() && !connectionError() ? 'Połączono z serwerem' : 'Brak połączenia z serwerem'}
            </div>
        </div>
    );
}
export default StartGame;