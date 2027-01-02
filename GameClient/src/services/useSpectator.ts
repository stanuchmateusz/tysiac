import { createSignal, onCleanup } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { watch } from "../utils/watch";
import { createDealSounds } from "./dealSounds";
import { createViewer } from "./viewer";
import { useRoomClosed } from "./roomClosed";
import { getCookie, adminTokenCookieName } from "../utils/Cookies";
import type { AdminSpectatorContext, AdminMove } from "../pages/Models";

export function useSpectator(code: () => string, admin = false) {
    const navigate = useNavigate();
    const [spectatorCtx, setContext] = createSignal<AdminSpectatorContext | null>(null);
    const [history, setHistory] = createSignal<AdminMove[]>([]);
    const [error, setError] = createSignal("");
    const [reconnecting, setReconnecting] = createSignal(false);
    const listen = useRoomClosed(code, admin ? "/sys/panel" : "/");

    watch(() => [code()], () => {
        const room = code();
        const token = admin && getCookie(adminTokenCookieName);
        if (admin && !token) return navigate("/403", { replace: true });
        setContext(null);
        setError("");
        setHistory([]);
        setReconnecting(false);
        const viewer = createViewer();
        const dealSounds = createDealSounds();
        const close = listen(viewer);
        let left = false;
        const fail = (failure: Error) => {
            if (left) return;
            if (failure.message === "Unauthorized") return navigate("/403", { replace: true });
            if (failure.message === "Game not found") return close(room, "missing");
            setError("Nie udało się połączyć ze stołem.");
        };
        if (admin) {
            viewer.on("AdminHistory", (key: string, moves: AdminMove[]) => {
                if (room === key) setHistory(moves);
            });
            viewer.on("AdminMove", (key: string, move: AdminMove) => {
                if (room === key) setHistory(previous => [...previous, move]);
            });
        }
        viewer.on(admin ? "AdminSpectatorUpdate" : "PublicSpectatorUpdate", (ctx: AdminSpectatorContext) => {
            dealSounds(viewer.connectionId, ctx.gameCtx.gamePhase, ctx.players.map(p => p.handCount ?? p.hand.length));
            setContext(ctx);
            setReconnecting(false);
            setError("");
        });
        watch(() => [viewer.connectionId], () => {
            if (!viewer.connectionId) {
                setReconnecting(!!spectatorCtx());
                return;
            }
            const request = admin ? viewer.invoke("AdminSpectateGame", token, room) : viewer.invoke("WatchGame", room);
            request.catch(error => {
                if (viewer.state === "Connected") fail(error);
            });
        });
        viewer.start().catch(fail);
        onCleanup(() => {
            left = true;
            void viewer.stop();
        });
    });
    return { spectatorCtx, error, history, reconnecting };
}
