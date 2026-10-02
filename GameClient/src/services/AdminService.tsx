import * as signalR from "@microsoft/signalr";
import { adminTokenCookieName, getCookie } from "../utils/Cookies";
import type {
    AdminGameLogList,
    AdminGameReplay,
    AdminGameSummary,
    AdminLobbySummary,
    AdminSpectatorContext,
    LobbyContext,
} from "../pages/Models";

const url = import.meta.env.VITE_BACKEND_URL;
if (!url) {
    throw new Error("BACKEND_URL is not defined");
}

export const AdminService = {
    connection: null as signalR.HubConnection | null,

    initConnection: function () {
        if (
            this.connection &&
            (this.connection.state === signalR.HubConnectionState.Connected ||
                this.connection.state === signalR.HubConnectionState.Connecting ||
                this.connection.state === signalR.HubConnectionState.Reconnecting)
        ) {
            return;
        }
        if (!this.connection) {
            this.connection = new signalR.HubConnectionBuilder()
                .withUrl(`${url}/gameHub`)
                .withAutomaticReconnect()
                .build();
        }
    },

    getConnectionState: function () {
        return this.connection?.state ?? signalR.HubConnectionState.Disconnected;
    },

    startConnection: async function () {
        this.initConnection();
        if (this.connection && this.connection.state === signalR.HubConnectionState.Disconnected) {
            await this.connection.start();
        }
    },

    stopConnection: async function () {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            await this.connection.stop();
        }
    },

    getToken: function (): string | null {
        return getCookie(adminTokenCookieName);
    },

    validateToken: async function (token: string): Promise<boolean> {
        await this.startConnection();
        return await this.connection!.invoke<boolean>("AdminValidateToken", token);
    },

    getAllLobbies: async function (token: string): Promise<AdminLobbySummary[]> {
        await this.startConnection();
        return await this.connection!.invoke<AdminLobbySummary[]>("AdminGetAllLobbies", token);
    },

    getAllGames: async function (token: string): Promise<AdminGameSummary[]> {
        await this.startConnection();
        return await this.connection!.invoke<AdminGameSummary[]>("AdminGetAllGames", token);
    },

    getLobbyDetail: async function (token: string, roomCode: string): Promise<LobbyContext> {
        await this.startConnection();
        return await this.connection!.invoke<LobbyContext>("AdminGetLobbyDetail", token, roomCode);
    },

    spectateGame: async function (token: string, roomCode: string): Promise<void> {
        await this.startConnection();
        await this.connection!.invoke("AdminSpectateGame", token, roomCode);
    },

    stopSpectating: async function (token: string, roomCode: string): Promise<void> {
        if (this.connection && this.connection.state === signalR.HubConnectionState.Connected) {
            await this.connection.invoke("AdminStopSpectating", token, roomCode);
        }
    },

    onSpectatorUpdate: function (handler: (ctx: AdminSpectatorContext) => void) {
        this.connection?.on("AdminSpectatorUpdate", handler);
    },

    offSpectatorUpdate: function (handler: (ctx: AdminSpectatorContext) => void) {
        this.connection?.off("AdminSpectatorUpdate", handler);
    },

    listGameLogs: async function (token: string): Promise<AdminGameLogList> {
        await this.startConnection();
        return await this.connection!.invoke<AdminGameLogList>("AdminListGameLogs", token);
    },

    getGameReplay: async function (token: string, gameId: string): Promise<AdminGameReplay> {
        await this.startConnection();
        return await this.connection!.invoke<AdminGameReplay>("AdminGetGameReplay", token, gameId);
    },
};

export default AdminService;
