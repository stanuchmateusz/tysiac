import { watch } from "../utils/watch";
import { createSignal, onCleanup } from "solid-js";
import { A, useParams } from "@solidjs/router";
import { createViewer } from "../services/viewer";
import type { AdminSpectatorContext } from "./Models";
import { createLeader } from "../components/table/TableCards";
import SpectatorTable from "../components/table/SpectatorTable";

const Watch = () => {
    const params = useParams<{ gameCode: string }>();
    const [spectatorCtx, setSpectatorCtx] = createSignal<AdminSpectatorContext | null>(null);
    const [error, setError] = createSignal<string | null>(null);

    watch(() => [params.gameCode], () => {
        if (!params.gameCode) return;
        const viewer = createViewer();
        const fail = () => setError("Nie można oglądać tego stołu.");
        viewer.on("PublicSpectatorUpdate", (ctx: AdminSpectatorContext) => setSpectatorCtx(ctx));
        // Also after a lost connection: the server knows us by a new id then.
        watch(() => [viewer.connectionId], () => {
            if (viewer.connectionId) viewer.invoke("WatchGame", params.gameCode).catch(() => {
                if (viewer.state === "Connected") fail();
            });
        });

        let left = false;
        viewer.start().catch(() => left || fail());
        onCleanup(() => {
            left = true;
            void viewer.stop();
        });
    });

    const gameCtx = () => spectatorCtx()?.gameCtx;

    const leader = createLeader(gameCtx);

    return (
        <div class="h-screen w-full flex flex-col p-2 sm:p-3 gap-2 sm:gap-3">
            <div class="hud px-4 py-2 text-center text-sm font-medium text-brass-light">
                Oglądasz stół <span class="font-mono">{params.gameCode}</span>
                <span class="ml-3 text-paper/70">karty graczy są zakryte</span>
                <A href="/" class="ml-4 text-paper underline underline-offset-2 hover:text-brass-light">
                    Wyjdź
                </A>
            </div>

            {error() && (
                <p class="text-wine-light text-center py-4">{error()}</p>
            )}

            {!spectatorCtx() && !error() && (
                <p class="text-paper/70 text-center py-8">Łączenie...</p>
            )}

            {spectatorCtx() && gameCtx() && (
                <SpectatorTable
                    spectatorCtx={spectatorCtx()!}
                    leaderId={leader()}
                    hideHands
                />
            )}
        </div>
    );
};

export default Watch;
