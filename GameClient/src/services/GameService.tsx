import * as signalR from "@microsoft/signalr"
import { getCookie, userIdCookieName } from "../utils/Cookies";
import type { AdminGameReplay, AdminSpectatorContext, PublicLobbySummary } from "../pages/Models";
import { getSelectedAvatar } from "../utils/Avatars";

const url = import.meta.env.VITE_BACKEND_URL
if (!url) {
    throw new Error("BACKEND_URL is not defined");
}

export const GameService = {

    connection: null as signalR.HubConnection | null,
    currentUserId: null as string | null,
    constructor(userId?: string) {
        this.initConnection(userId);
    },
    initConnection: function (userId?: string) {
        const resolvedUserId = userId ?? getCookie(userIdCookieName);
        if (this.connection &&
            (this.connection.state === signalR.HubConnectionState.Connected ||
                this.connection.state === signalR.HubConnectionState.Connecting ||
                this.connection.state === signalR.HubConnectionState.Reconnecting)) {
            // Already connected or connecting, do nothing
            return;
        }
        if (this.connection && this.currentUserId !== resolvedUserId) {
            this.connection.stop().catch(() => undefined);
            this.connection = null;
        }
        if (!this.connection) {
            const encodedUserId = resolvedUserId ? encodeURIComponent(resolvedUserId) : null;
            const hubUrl = encodedUserId ? `${url}/gameHub?userId=${encodedUserId}` : `${url}/gameHub`;
            const connection = new signalR.HubConnectionBuilder()
                .withUrl(hubUrl, { withCredentials: true })
                .withAutomaticReconnect()
                .build();
            this.connection = connection;
            this.currentUserId = resolvedUserId ?? null;
        }
    }
    ,
    getConnectionState: function () {
        if (this.connection) {
            return this.connection.state;
        }
        return signalR.HubConnectionState.Disconnected;
    }
    ,
    startConnection: async function () {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Disconnected) {
            await this.connection.start()
        }
    },
    ensureStarted: async function () {
        this.initConnection();
        const state = this.connection?.state;
        if (state === signalR.HubConnectionState.Reconnecting || state === signalR.HubConnectionState.Connecting) {
            await this.connection?.stop().catch(() => undefined);
            this.connection = null;
            this.initConnection();
        }
        await this.startConnection();
        if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) {
            throw new Error("Connection is not established");
        }
    },
    stopConnection: async function () {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            await this.connection.stop();
        }
    },
    joinRoom: async function (roomCode: string, nickname: string, password?: string) {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            await this.connection.invoke("JoinRoom", roomCode, nickname, getSelectedAvatar(), password ?? null);
        } else {
            console.error(" Connection is not established or is disconnected.");
            throw new Error("Brak połączenia z serwerem");
        }
    },
    joinDiscordChannelLobby: async function (channelId: string, nickname: string) {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            await this.connection.invoke("JoinDiscordChannelLobby", channelId, nickname, getSelectedAvatar());
        } else {
            console.error(" Connection is not established or is disconnected.");
        }
    },
    createRoom: async function (nickname: string, isPublic: boolean = true, password?: string) {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            await this.connection.invoke("CreateRoom", nickname, isPublic, getSelectedAvatar(), password ?? null);
        } else {
            console.error(" Connection is not established or is disconnected.");
            throw new Error("Brak połączenia z serwerem");
        }
    },
    getPublicLobbies: async function (): Promise<PublicLobbySummary[]> {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            return await this.connection.invoke<PublicLobbySummary[]>("GetPublicLobbies");
        }
        console.error(" Connection is not established or is disconnected.");
        return [];
    },
    setLobbyPublic: async function (roomCode: string, isPublic: boolean) {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            await this.connection.invoke("SetLobbyPublic", roomCode, isPublic);
        } else {
            console.error(" Connection is not established or is disconnected.");
        }
    },
    setLobbyPassword: async function (roomCode: string, password: string | null) {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            await this.connection.invoke("SetLobbyPassword", roomCode, password);
        } else {
            console.error(" Connection is not established or is disconnected.");
            throw new Error("Brak połączenia z serwerem");
        }
    },
    getLobbyPassword: async function (roomCode: string): Promise<string | null> {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            return await this.connection.invoke<string | null>("GetLobbyPassword", roomCode);
        }
        console.error(" Connection is not established or is disconnected.");
        return null;
    },
    onLobbyCreated: function (callback: (roomCode: string) => void) {
        if (this.connection) {
            this.connection.on("RoomCreated", (roomCode: string) => {
                callback(roomCode);
            });
        }
        else {
            console.error("Connection is not established or is disconnected.");
        }
    },
    offRoomCreated: function () {
        if (this.connection) {
            this.connection.off("RoomCreated");
        }
    },
    onLobbyJoined: function (callback: (roomCode: string) => void) {
        if (this.connection) {
            this.connection.on("RoomJoined", (roomCode: string) => {
                callback(roomCode);
            });
        }
        else {
            console.error("Connection is not established or is disconnected.");
        }
    },
    offRoomJoined: function () {
        if (this.connection) {
            this.connection.off("RoomJoined");
        }
    },
    getFinishedReplay: async function (gameId: string): Promise<AdminGameReplay> {
        if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) {
            throw new Error("Connection is not established");
        }
        return await this.connection.invoke<AdminGameReplay>("GetFinishedReplay", gameId);
    },
    watchGame: async function (roomCode: string) {
        if (!this.connection || this.connection.state !== signalR.HubConnectionState.Connected) {
            throw new Error("Connection is not established");
        }
        await this.connection.invoke("WatchGame", roomCode);
    },
    stopWatching: async function (roomCode: string) {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            await this.connection.invoke("StopWatching", roomCode);
        }
    },
    onPublicSpectatorUpdate: function (callback: (ctx: AdminSpectatorContext) => void) {
        this.connection?.on("PublicSpectatorUpdate", callback);
    },
    offPublicSpectatorUpdate: function (callback: (ctx: AdminSpectatorContext) => void) {
        this.connection?.off("PublicSpectatorUpdate", callback);
    }
};
export default GameService;