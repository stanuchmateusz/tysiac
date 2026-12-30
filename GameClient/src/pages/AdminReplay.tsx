import { watch } from "../utils/watch";
import { createSignal } from "solid-js";
import { useNavigate, useParams } from "@solidjs/router";
import AdminService from "../services/AdminService";
import type { AdminGameReplay } from "./Models";
import { adminTokenCookieName, getCookie } from "../utils/Cookies";
import ReplayPlayer from "../components/ReplayPlayer";

const AdminReplay = () => {
    const navigate = useNavigate();
    const params = useParams<{ gameId: string }>();
    const [replay, setReplay] = createSignal<AdminGameReplay | null>(null);
    const [error, setError] = createSignal<string | null>(null);

    watch(() => [params.gameId], () => {
        const token = getCookie(adminTokenCookieName);
        if (!token || !params.gameId) {
            navigate("/403", { replace: true });
            return;
        }

        const init = async () => {
            try {
                const valid = await AdminService.validateToken(token);
                if (!valid) {
                    navigate("/403", { replace: true });
                    return;
                }
                const data = await AdminService.getGameReplay(token, params.gameId);
                setReplay(data);
            } catch {
                setError("Replay not found");
            }
        };

        init();
    });

    const last = () => replay() && replay()!.frames.length > 0 ? replay()!.frames[replay()!.frames.length - 1] : null;

    return (
        <div class="h-screen w-full flex flex-col p-2 sm:p-3 gap-2 sm:gap-3">
            {error() && (
                <p class="text-wine-light text-center py-4">{error()}</p>
            )}

            {!replay() && !error() && (
                <p class="text-paper/70 text-center py-8">Loading replay...</p>
            )}

            {replay() && (
                <ReplayPlayer
                    frames={replay()!.frames}
                    title={`Replay — ${replay()!.roomCode}`}
                    backHref="/sys/panel"
                    backLabel="Back to panel"
                    unfinishedNote={last() && last()!.eventType !== "game_end" ? "Unfinished — log stops before game over" : null}
                />
            )}
        </div>
    );
};

export default AdminReplay;
