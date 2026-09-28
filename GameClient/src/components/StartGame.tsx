import { useState, useEffect } from "react";
import GameService from "../services/GameService";
import { ParseHubExcepion, MapErrorMessage } from "../utils/ErrorParser";
import { useNavigate } from "react-router-dom";
import * as signalR from "@microsoft/signalr";
import { getCookie, setCookie, userIdCookieName, userNicknameCookieName } from "../utils/Cookies";
import { useNotification } from "../utils/NotificationContext";
import MusicService from "../services/MusicService";
import DiscordActivityService from "../services/DiscordActivityService";
import { useDiscordLayout } from "../hooks/useDiscordLayout";
import { useSelectedAvatar } from "../utils/Avatars";
import Avatar from "./Avatar";
import AvatarPicker from "./AvatarPicker";

const StartGame = ({
    code,
    nickname: externalNickname,
    onNicknameChange,
    onReadyChange,
}: {
    code: string | undefined;
    nickname?: string;
    onNicknameChange?: (nickname: string) => void;
    onReadyChange?: (ready: boolean) => void;
}) => {
    const [nickname, setNickname] = useState(externalNickname ?? (getCookie(userNicknameCookieName) || ""));
    const [roomCode, setRoomCode] = useState(code ?? "");
    const [isPublic, setIsPublic] = useState(true);
    const [isReady, setIsReady] = useState(false);
    const [connectionError, setConnectionError] = useState<string | null>(null);
    const { notify } = useNotification()
    const { isEmbedded } = useDiscordLayout();
    const [avatar, setAvatar] = useSelectedAvatar();
    const [showAvatarPicker, setShowAvatarPicker] = useState(false);

    const navigate = useNavigate();

    const updateReady = (ready: boolean) => {
        setIsReady(ready);
        onReadyChange?.(ready);
    };

    const updateNickname = (value: string) => {
        setNickname(value);
        onNicknameChange?.(value);
    };

    useEffect(() => {
        if (externalNickname !== undefined && externalNickname !== nickname) {
            setNickname(externalNickname);
        }
    }, [externalNickname]);

    useEffect(() => {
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

            try {
                const preferredUserId = discordUser?.id ?? DiscordActivityService.getUserId() ?? undefined;

                if (preferredUserId) {
                    setCookie(userIdCookieName, preferredUserId, 30);
                }

                if (discordUser?.username && nickname.trim().length === 0) {
                    updateNickname(discordUser.username);
                    setCookie(userNicknameCookieName, discordUser.username, 30);
                }

                if (!GameService.connection || GameService.connection.state === signalR.HubConnectionState.Disconnected) {
                    GameService.constructor(preferredUserId);
                    await GameService.startConnection();
                }

                GameService.connection?.on("ReconnectState", (state: any) => {
                    console.log("Reconnect state code:", state);
                    navigate("/game/" + state, { replace: true });
                });

                GameService.onLobbyCreated((roomCode: string) => {
                    navigate(`/lobby/${roomCode}`);
                });

                GameService.onLobbyJoined((roomCode: string) => {
                    navigate(`/lobby/${roomCode}`);
                });

                const ensureConnection = async () => {
                    try {
                        if (GameService.getConnectionState() !== window.signalR.HubConnectionState.Connected) {
                            await GameService.startConnection();
                        }
                        updateReady(true);

                        if (DiscordActivityService.isEmbedded()) {
                            const channelId = await DiscordActivityService.getChannelId();
                            const resolvedNickname = nickname.trim() || discordUser?.username || getCookie(userNicknameCookieName) || "";
                            if (channelId && validateNickname(resolvedNickname)) {
                                await GameService.joinDiscordChannelLobby(channelId, resolvedNickname);
                            } else if (channelId && !validateNickname(resolvedNickname)) {
                                notify({
                                    message: "Ustaw pseudonim (3–25 znaków), aby dołączyć do lobby Discord.",
                                    type: "error"
                                });
                            }
                        }
                    } catch (error) {
                        console.error("Błąd podczas nawiązywania połączenia z serwerem:", error);
                        setConnectionError("Błąd podczas nawiązywania połączenia z serwerem. Sprawdź połączenie internetowe i spróbuj ponownie.");
                        updateReady(false);
                    }
                };

                if (window.signalR && window.signalR.HubConnectionState) {
                    await ensureConnection();
                } else {
                    if (GameService.getConnectionState() !== 'Connected') {
                        try {
                            await GameService.startConnection();
                            updateReady(true);
                        } catch {
                            setConnectionError("Błąd podczas nawiązywania połączenia z serwerem. Sprawdź połączenie internetowe i spróbuj ponownie.");
                            updateReady(false);
                            GameService.constructor(preferredUserId);
                            await GameService.startConnection();
                            updateReady(true);
                        }
                    } else {
                        updateReady(true);
                    }
                }
            } catch (error) {
                console.error("Connection init failed:", error);
                setConnectionError("Błąd podczas nawiązywania połączenia z serwerem. Sprawdź połączenie internetowe i spróbuj ponownie.");
                updateReady(false);
            }
        };

        initializeConnection();
        return () => {
            GameService.offRoomCreated();
            GameService.offRoomJoined();
        };
    }, [navigate]);

    const handleHostGame = async () => {

        if (!validateNickname(nickname)) {
            notify({
                message: "Nieprawidłowy pseudonim. Upewnij się, że ma od 3 do 20 znaków i zawiera tylko litery, cyfry lub podkreślenia.",
                type: "error"
            });
            console.error("Nieprawidłowy pseudonim. Upewnij się, że ma od 3 do 20 znaków i zawiera tylko litery, cyfry lub podkreślenia.");
            return;
        }
        if (!isReady) {
            console.warn("Połączenie nie jest jeszcze gotowe.");
            setConnectionError("Połączenie nie jest jeszcze gotowe.")
            return;
        }
        MusicService.playClick()
        setCookie(userNicknameCookieName, nickname, 30);
        GameService.createRoom(nickname, isPublic)
            .catch(err => {
                console.error("Błąd podczas tworzenia pokoju:", err);
            });

    }

    const handleJoinGame = async () => {

        if (!validateNickname(nickname)) {
            console.error("Nieprawidłowy pseudonim. Upewnij się, że ma od 3 do 20 znaków i zawiera tylko litery, cyfry lub podkreślenia.");
            notify({
                message: "Nieprawidłowy pseudonim. Upewnij się, że ma od 3 do 20 znaków i zawiera tylko litery, cyfry lub podkreślenia.",
                type: "error"
            });
            return;
        }
        if (!validateRoomCode(roomCode)) {
            console.error("Nieprawidłowy kod pokoju. Upewnij się, że ma 8 znaków i zawiera tylko wielkie litery i cyfry.");
            notify({
                message: "Nieprawidłowy kod pokoju. Upewnij się, że ma 8 znaków i zawiera tylko wielkie litery i cyfry.",
                type: "error"
            });
            return;
        }
        if (!isReady) {
            console.warn("Połączenie nie jest jeszcze gotowe.");
            notify({
                message: "Połączenie nie jest jeszcze gotowe.",
                type: "error"
            });
            return;
        }
        MusicService.playClick()
        setCookie(userNicknameCookieName, nickname, 30);
        GameService.joinRoom(roomCode, nickname)
            .catch((err: Error) => {
                var ex = ParseHubExcepion(err);

                console.error("Błąd podczas dołączania do pokoju:", ex);
                notify({
                    message: "Błąd podczas dołączania do pokoju. " + MapErrorMessage(ex),
                    type: "error"
                });
            });
    }
    useEffect(() => {
        if (GameService.getConnectionState() === signalR.HubConnectionState.Connected) {
            updateReady(true);
        } else {
            updateReady(false);
        }
    }, [GameService.getConnectionState()]);
    const validateNickname = (nickname: string) => {
        return nickname.length >= 3 &&
            nickname.length <= 25 &&
            /^[a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ _]+$/.test(nickname);
    }

    const validateRoomCode = (roomCode: string) => {
        return roomCode.length === 8 && /^[A-Z0-9]{8}$/.test(roomCode);
    }

    return (
        <div className="flex flex-col w-full gap-4">
            {connectionError && (
                <div className="dialog-backdrop z-[200]">
                    <div className="panel panel-framed px-8 py-9 flex flex-col items-center max-w-sm w-full animate-fade-in">
                        <div className="eyebrow text-wine mb-1">Brak połączenia</div>
                        <h2 className="title text-2xl text-ink mb-3">Błąd połączenia</h2>
                        <p className="text-ink-soft mb-6 text-center">{connectionError}</p>
                        <button className="btn btn-primary" onClick={() => window.location.reload()}>
                            Spróbuj ponownie
                        </button>
                    </div>
                </div>
            )}

            <div>
                <label htmlFor="nickname" className="eyebrow block mb-1.5">Gracz</label>
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={() => setShowAvatarPicker(v => !v)}
                        className={`rounded-full cursor-pointer transition-shadow ${showAvatarPicker ? "ring-2 ring-felt-600 ring-offset-2 ring-offset-paper" : "hover:ring-2 hover:ring-paper-edge hover:ring-offset-2 hover:ring-offset-paper"}`}
                        title="Zmień awatar"
                        aria-label="Zmień awatar"
                        aria-expanded={showAvatarPicker}
                    >
                        <Avatar avatar={avatar} seed={avatar} size="lg" />
                    </button>
                    <input
                        id="nickname"
                        type="text"
                        name="nickname"
                        maxLength={20}
                        pattern="[a-zA-Z0-9_]{3,20}"
                        required
                        placeholder="Twój pseudonim"
                        className="field text-lg"
                        value={nickname}
                        onChange={e => updateNickname(e.target.value)}
                    />
                </div>
                {showAvatarPicker && (
                    <div className="panel-section p-3 mt-3 animate-fade-in">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-sm font-semibold text-ink">Wybierz awatar</span>
                            <button type="button" className="text-xs link cursor-pointer" onClick={() => setShowAvatarPicker(false)}>
                                Gotowe
                            </button>
                        </div>
                        <AvatarPicker value={avatar} onChange={setAvatar} />
                    </div>
                )}
            </div>

            {!isEmbedded && (
            <>
            <div className="flex flex-col gap-2.5">
                <button className="btn btn-primary btn-lg w-full" onClick={handleHostGame}>
                    Załóż pokój
                </button>
                <label className="flex items-center gap-2.5 text-sm text-ink-soft cursor-pointer select-none self-start">
                    <input
                        type="checkbox"
                        className="check"
                        checked={isPublic}
                        onChange={e => setIsPublic(e.target.checked)}
                    />
                    <span className="leading-snug">Pokój widoczny na liście publicznej</span>
                </label>
            </div>

            <div className="flex items-center gap-3" aria-hidden>
                <hr className="rule flex-1" />
                <span className="eyebrow">lub dołącz kodem</span>
                <hr className="rule flex-1" />
            </div>

            <div className="flex flex-col sm:flex-row gap-3 w-full">
                <input
                    type="password"
                    maxLength={8}
                    pattern="[A-Z0-9]{8}"
                    placeholder="Kod pokoju"
                    aria-label="Kod pokoju"
                    className="field flex-1 min-w-0 font-mono tracking-widest"
                    value={roomCode}
                    onChange={e => setRoomCode(e.target.value)}
                />
                <button className="btn btn-secondary w-full sm:w-auto sm:min-w-[8rem]" onClick={handleJoinGame}>
                    Dołącz
                </button>
            </div>
            </>
            )}

            <div className={`flex items-center justify-center gap-2 text-xs font-semibold select-none ${isReady && !connectionError ? 'text-ink-muted' : 'text-wine animate-pulse'}`}>
                <span className={`inline-block w-2 h-2 rounded-full ${isReady && !connectionError ? 'bg-felt-500' : 'bg-wine'}`} />
                {isReady && !connectionError ? 'Połączono z serwerem' : 'Brak połączenia z serwerem'}
            </div>
        </div>
    );
}
export default StartGame;