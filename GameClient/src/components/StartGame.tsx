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
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
                    <div className="bg-white rounded-2xl shadow-2xl px-8 py-10 flex flex-col items-center max-w-sm w-full border border-red-300 animate-fade-in">
                        <div className="mb-4 text-red-500">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12c0 4.97-4.03 9-9 9s-9-4.03-9-9 4.03-9 9-9 9 4.03 9 9z" />
                            </svg>
                        </div>
                        <h2 className="text-xl font-bold text-gray-800 mb-2">Błąd połączenia</h2>
                        <p className="text-gray-600 mb-6 text-center">{connectionError}</p>
                        <button
                            className="px-6 cursor-pointer py-2 bg-gradient-to-r from-red-500 to-red-700 hover:from-red-600 hover:to-red-800 text-white rounded-lg font-semibold shadow-md transition-all duration-150"
                            onClick={() => window.location.reload()}
                        >
                            Spróbuj ponownie
                        </button>
                    </div>
                </div>
            )}

            <input
                type="text"
                name="nickname"
                maxLength={20}
                pattern="[a-zA-Z0-9_]{3,20}"
                required
                placeholder="Twój pseudonim..."
                className="p-3 border border-gray-700 rounded-lg bg-neutral-800 text-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-lg w-full"
                value={nickname}
                onChange={e => updateNickname(e.target.value)}
            />

            {!isEmbedded && (
            <>
            <div className="w-full rounded-xl border border-gray-700 bg-neutral-800/60 p-4 flex flex-col gap-3">
                <button
                    className="w-full px-6 py-3 bg-gradient-to-r from-blue-500 to-blue-700 hover:from-blue-600 hover:to-blue-800 text-white rounded-lg font-semibold shadow-md transition-all duration-150 cursor-pointer text-lg"
                    onClick={handleHostGame}
                >
                    Zostań gospodarzem
                </button>
                <label className="flex w-full items-center gap-3 rounded-lg border border-gray-700/80 bg-neutral-900/50 px-4 py-3 text-sm text-gray-300 cursor-pointer select-none">
                    <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 accent-blue-500"
                        checked={isPublic}
                        onChange={e => setIsPublic(e.target.checked)}
                    />
                    <span className="leading-snug">Pokój widoczny na liście publicznej</span>
                </label>
            </div>

            <div className="flex flex-col gap-2">
                <p className="text-xs font-medium uppercase tracking-wide text-gray-500 text-center">
                    lub dołącz kodem
                </p>
                <div className="flex flex-col sm:flex-row gap-3 w-full">
                    <input
                        type="password"
                        maxLength={8}
                        pattern="[A-Z0-9]{8}"
                        placeholder="Kod pokoju..."
                        className="flex-1 p-3 border border-gray-700 rounded-lg bg-neutral-800 text-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-lg min-w-0"
                        value={roomCode}
                        onChange={e => setRoomCode(e.target.value)}
                    />
                    <button
                        className="px-6 py-3 bg-gradient-to-r from-green-500 to-green-700 hover:from-green-600 hover:to-green-800 text-white rounded-lg font-semibold shadow-md transition-all duration-150 cursor-pointer text-lg w-full sm:w-auto sm:min-w-[9.5rem]"
                        onClick={handleJoinGame}
                    >
                        Dołącz
                    </button>
                </div>
            </div>
            </>
            )}

            <div className={`text-center text-xs font-semibold select-none transition-all duration-200 ${isReady && !connectionError ? 'text-gray-300' : 'text-red-200 animate-pulse'}`}>
                {isReady && !connectionError ? 'Połączono z serwerem' : 'Brak połączenia z serwerem'}
            </div>
        </div>
    );
}
export default StartGame;