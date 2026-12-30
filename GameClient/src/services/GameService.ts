import { Connection } from "./Connection";
import { getCookie, userIdCookieName } from "../utils/Cookies";
import type { AdminGameReplay, AdminSpectatorContext, PublicLobbySummary } from "../pages/Models";
import { getSelectedAvatar } from "../utils/Avatars";

const url = import.meta.env.VITE_BACKEND_URL;
if (!url) {
    throw new Error("BACKEND_URL is not defined");
}

const call = <T = void>(method: string, ...args: unknown[]): Promise<T> =>
    GameService.connection?.invoke<T>(method, ...args) ?? Promise.reject(new Error("Brak połączenia z serwerem"));

export const GameService = {
    connection: null as Connection | null,
    currentUserId: null as string | null,

    /** Prepares a connection for this player. Keeps the current one while it is in use. */
    initConnection(userId?: string) {
        const resolvedUserId = userId ?? getCookie(userIdCookieName);
        if (this.connection) {
            if (this.connection.state !== "Disconnected" || this.currentUserId === resolvedUserId) return;
        }
        this.connection = new Connection(url, resolvedUserId);
        this.currentUserId = resolvedUserId;
    },
    getConnectionState() {
        return this.connection?.state ?? "Disconnected";
    },
    async startConnection() {
        if (this.connection?.state === "Disconnected") await this.connection.start();
    },
    async ensureStarted() {
        this.initConnection();
        const state = this.connection?.state;
        if (state === "Reconnecting" || state === "Connecting") {
            await this.connection?.stop();
            this.connection = null;
            this.initConnection();
        }
        await this.startConnection();
    },
    async stopConnection() {
        await this.connection?.stop();
    },

    joinRoom: (roomCode: string, nickname: string, password?: string) =>
        call("JoinRoom", roomCode, nickname, getSelectedAvatar(), password ?? null),
    joinDiscordChannelLobby: (channelId: string, nickname: string) =>
        call("JoinDiscordChannelLobby", channelId, nickname, getSelectedAvatar()),
    createRoom: (nickname: string, isPublic: boolean = true, password?: string) =>
        call("CreateRoom", nickname, isPublic, getSelectedAvatar(), password ?? null),
    getPublicLobbies: () => call<PublicLobbySummary[]>("GetPublicLobbies"),
    setLobbyPublic: (roomCode: string, isPublic: boolean) => call("SetLobbyPublic", roomCode, isPublic),
    setLobbyPassword: (roomCode: string, password: string | null) => call("SetLobbyPassword", roomCode, password),
    getLobbyPassword: (roomCode: string) => call<string | null>("GetLobbyPassword", roomCode),
    getFinishedReplay: (gameId: string) => call<AdminGameReplay>("GetFinishedReplay", gameId),
    watchGame: (roomCode: string) => call("WatchGame", roomCode),
    stopWatching: (roomCode: string) => call("StopWatching", roomCode),

    onLobbyCreated(callback: (roomCode: string) => void) {
        this.connection?.on("RoomCreated", callback);
    },
    offRoomCreated() {
        this.connection?.off("RoomCreated");
    },
    onLobbyJoined(callback: (roomCode: string) => void) {
        this.connection?.on("RoomJoined", callback);
    },
    offRoomJoined() {
        this.connection?.off("RoomJoined");
    },
    onPublicSpectatorUpdate(callback: (ctx: AdminSpectatorContext) => void) {
        this.connection?.on("PublicSpectatorUpdate", callback);
    },
    offPublicSpectatorUpdate(callback: (ctx: AdminSpectatorContext) => void) {
        this.connection?.off("PublicSpectatorUpdate", callback);
    },
};
export default GameService;
