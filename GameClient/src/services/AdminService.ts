import { Connection } from "./Connection";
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

/** The admin panel has its own connection, so it never takes over the admin's seat in a game. */
const connection = new Connection(url);
let starting: Promise<void> | null = null;

const startConnection = async () => {
    if (connection.state === "Disconnected") {
        starting = connection.start().finally(() => (starting = null));
    }
    await starting;
};

const call = async <T = void>(method: string, ...args: unknown[]): Promise<T> => {
    await startConnection();
    return connection.invoke<T>(method, ...args);
};

export const AdminService = {
    startConnection,
    getConnectionState: () => connection.state,
    stopConnection: () => connection.stop(),
    getToken: (): string | null => getCookie(adminTokenCookieName),

    validateToken: (token: string) => call<boolean>("AdminValidateToken", token),
    getAllLobbies: (token: string) => call<AdminLobbySummary[]>("AdminGetAllLobbies", token),
    getAllGames: (token: string) => call<AdminGameSummary[]>("AdminGetAllGames", token),
    getLobbyDetail: (token: string, roomCode: string) => call<LobbyContext>("AdminGetLobbyDetail", token, roomCode),
    spectateGame: (token: string, roomCode: string) => call("AdminSpectateGame", token, roomCode),
    stopSpectating: async (token: string, roomCode: string) => {
        if (connection.state === "Connected") await connection.invoke("AdminStopSpectating", token, roomCode);
    },
    listGameLogs: (token: string) => call<AdminGameLogList>("AdminListGameLogs", token),
    getGameReplay: (token: string, gameId: string) => call<AdminGameReplay>("AdminGetGameReplay", token, gameId),

    onSpectatorUpdate: (handler: (ctx: AdminSpectatorContext) => void) => connection.on("AdminSpectatorUpdate", handler),
    offSpectatorUpdate: (handler: (ctx: AdminSpectatorContext) => void) =>
        connection.off("AdminSpectatorUpdate", handler),
};

export default AdminService;
