import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import AdminService from "../services/AdminService";
import type { AdminSpectatorContext } from "./Models";
import { adminTokenCookieName, getCookie } from "../utils/Cookies";
import SpectatorTable from "../components/table/SpectatorTable";

const AdminSpectate = () => {
    const navigate = useNavigate();
    const { gameCode } = useParams<{ gameCode: string }>();
    const [spectatorCtx, setSpectatorCtx] = useState<AdminSpectatorContext | null>(null);
    const [error, setError] = useState<string | null>(null);
    const firstPlayerInCurrentTake = useRef<string | null>(null);

    useEffect(() => {
        const token = getCookie(adminTokenCookieName);
        if (!token || !gameCode) {
            navigate("/403", { replace: true });
            return;
        }

        const handleUpdate = (ctx: AdminSpectatorContext) => {
            setSpectatorCtx(ctx);
        };

        const init = async () => {
            try {
                const valid = await AdminService.validateToken(token);
                if (!valid) {
                    navigate("/403", { replace: true });
                    return;
                }
                AdminService.onSpectatorUpdate(handleUpdate);
                await AdminService.spectateGame(token, gameCode);
            } catch {
                setError("Failed to connect as spectator");
            }
        };

        init();

        return () => {
            AdminService.offSpectatorUpdate(handleUpdate);
            AdminService.stopSpectating(token, gameCode).catch(() => undefined);
        };
    }, [gameCode, navigate]);

    const gameCtx = spectatorCtx?.gameCtx;

    useEffect(() => {
        if (gameCtx && gameCtx.cardsOnTable?.length === 0 && gameCtx.currentPlayer) {
            firstPlayerInCurrentTake.current = gameCtx.currentPlayer.connectionId;
        }
    }, [gameCtx?.cardsOnTable, gameCtx?.currentPlayer]);

    return (
        <div className="h-screen w-full flex flex-col p-2 sm:p-3 gap-2 sm:gap-3">
            <div className="hud px-4 py-2 text-center text-sm font-medium text-brass-light">
                Admin spectate (hidden) — <span className="font-mono">{gameCode}</span>
                <Link to="/sys/panel" className="ml-4 text-paper underline underline-offset-2 hover:text-brass-light">
                    Back to panel
                </Link>
            </div>

            {error && (
                <p className="text-wine-light text-center py-4">{error}</p>
            )}

            {!spectatorCtx && !error && (
                <p className="text-paper/70 text-center py-8">Connecting...</p>
            )}

            {spectatorCtx && gameCtx && (
                <SpectatorTable
                    spectatorCtx={spectatorCtx}
                    firstPlayerInCurrentTake={firstPlayerInCurrentTake}
                />
            )}
        </div>
    );
};

export default AdminSpectate;
