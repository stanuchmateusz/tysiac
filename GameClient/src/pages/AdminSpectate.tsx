import { A, useParams } from "@solidjs/router";
import { useSpectator } from "../services/useSpectator";
import MoveHistory from "../components/MoveHistory";
import { createLeader } from "../components/table/TableCards";
import SpectatorTable from "../components/table/SpectatorTable";

const AdminSpectate = () => {
    const params = useParams<{ gameCode: string }>();
    const { spectatorCtx, error, reconnecting, history } = useSpectator(() => params.gameCode, true);
    const gameCtx = () => spectatorCtx()?.gameCtx;

    const leader = createLeader(gameCtx);

    return (
        <div class="h-dvh w-full flex flex-col p-2 sm:p-3 gap-2 sm:gap-3">
            <div class="hud px-4 py-2 text-center text-sm font-medium text-brass-light">
                Ukryty podgląd · Stół <span class="font-mono">{params.gameCode}</span>
                <MoveHistory moves={history()} players={spectatorCtx()?.players ?? []} />
                <A href="/sys/panel" class="ml-4 text-paper underline underline-offset-2 hover:text-brass-light">
                    Wróć do panelu
                </A>
            </div>

            {reconnecting() && !error() && <p class="text-center text-brass-light">Ponowne łączenie…</p>}
            {error() && (
                <p class="text-wine-light text-center py-4">{error()}</p>
            )}

            {!spectatorCtx() && !error() && (
                <p class="text-paper/70 text-center py-8">Łączenie…</p>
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
