import { watch } from "../utils/watch";
import { createSignal, onCleanup } from "solid-js";
import { A, useNavigate, useParams } from "@solidjs/router";
import AdminService from "../services/AdminService";
import type { AdminSpectatorContext } from "./Models";
import { adminTokenCookieName, getCookie } from "../utils/Cookies";
import { createLeader } from "../components/table/TableCards";
import SpectatorTable from "../components/table/SpectatorTable";

const AdminSpectate = () => {
    const navigate = useNavigate();
    const params = useParams<{ gameCode: string }>();
    const [spectatorCtx, setSpectatorCtx] = createSignal<AdminSpectatorContext | null>(null);
    const [error, setError] = createSignal<string | null>(null);

    watch(() => [params.gameCode], () => {
        const token = getCookie(adminTokenCookieName);
        if (!token || !params.gameCode) {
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
                await AdminService.spectateGame(token, params.gameCode);
            } catch {
                setError("Failed to connect as spectator");
            }
        };

        init();

        onCleanup(() => {
            AdminService.offSpectatorUpdate(handleUpdate);
            AdminService.stopSpectating(token, params.gameCode).catch(() => undefined);
        });
    });

    const gameCtx = () => spectatorCtx()?.gameCtx;

    const leader = createLeader(gameCtx);

    return (
        <div class="h-screen w-full flex flex-col p-2 sm:p-3 gap-2 sm:gap-3">
            <div class="hud px-4 py-2 text-center text-sm font-medium text-brass-light">
                Admin spectate (hidden) — <span class="font-mono">{params.gameCode}</span>
                <A href="/sys/panel" class="ml-4 text-paper underline underline-offset-2 hover:text-brass-light">
                    Back to panel
                </A>
            </div>

            {error() && (
                <p class="text-wine-light text-center py-4">{error()}</p>
            )}

            {!spectatorCtx() && !error() && (
                <p class="text-paper/70 text-center py-8">Connecting...</p>
            )}

            {spectatorCtx() && gameCtx() && (
                <SpectatorTable
                    spectatorCtx={spectatorCtx()!}
                    leaderId={leader()}
                />
            )}
        </div>
    );
};

export default AdminSpectate;
