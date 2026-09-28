import * as signalR from "@microsoft/signalr"
import { getCookie, userIdCookieName } from "../utils/Cookies";
import type { PublicLobbySummary } from "../pages/Models";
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
            const connection = new signalR.HubConnectionBuilder()
                .withUrl(encodedUserId ? `${url}/gameHub?userId=${encodedUserId}` : `${url}/gameHub`)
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
    stopConnection: async function () {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            await this.connection.stop();
        }
    },
    joinRoom: async function (roomCode: string, nickname: string) {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            await this.connection.invoke("JoinRoom", roomCode, nickname, getSelectedAvatar())
        } else {
            console.error(" Connection is not established or is disconnected.");
        }
    },
    joinDiscordChannelLobby: async function (channelId: string, nickname: string) {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            await this.connection.invoke("JoinDiscordChannelLobby", channelId, nickname, getSelectedAvatar());
        } else {
            console.error(" Connection is not established or is disconnected.");
        }
    },
    createRoom: async function (nickname: string, isPublic: boolean = true) {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            await this.connection.invoke("CreateRoom", nickname, isPublic, getSelectedAvatar())
                .catch(err => {
                    console.error("Error creating room:", err);
                }
                );
        } else {
            console.error(" Connection is not established or is disconnected.");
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
    }
};
export default GameService;