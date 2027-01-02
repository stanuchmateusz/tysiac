import { createViewer } from "./viewer";
import { adminTokenCookieName, getCookie } from "../utils/Cookies";
import type {
    AdminGameLogList,
    AdminGameReplay,
    AdminGameSummary,
    AdminLobbySummary,
    LobbyContext,
} from "../pages/Models";

const connection = createViewer();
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
    closeGame: (token: string, game: AdminGameSummary) => call("AdminCloseGame", token, game.code, game.gameId),
    listGameLogs: (token: string) => call<AdminGameLogList>("AdminListGameLogs", token),
    getGameReplay: (token: string, gameId: string) => call<AdminGameReplay>("AdminGetGameReplay", token, gameId),
};

export default AdminService;
