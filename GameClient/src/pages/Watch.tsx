import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import GameService from "../services/GameService";
import type { AdminSpectatorContext } from "./Models";
import SpectatorTable from "../components/table/SpectatorTable";

const Watch = () => {
    const { gameCode } = useParams<{ gameCode: string }>();
    const [spectatorCtx, setSpectatorCtx] = useState<AdminSpectatorContext | null>(null);
    const [error, setError] = useState<string | null>(null);
    const firstPlayerInCurrentTake = useRef<string | null>(null);

    useEffect(() => {
        if (!gameCode) return;
        let cancelled = false;

        const handleUpdate = (ctx: AdminSpectatorContext) => {
            if (!cancelled) setSpectatorCtx(ctx);
        };

        const init = async () => {
            try {
                await GameService.ensureStarted();
                GameService.onPublicSpectatorUpdate(handleUpdate);
                await GameService.watchGame(gameCode);
            } catch {
                if (!cancelled) setError("Nie można oglądać tego stołu.");
            }
        };

        init();
        return () => {
            cancelled = true;
            GameService.offPublicSpectatorUpdate(handleUpdate);
            GameService.stopWatching(gameCode).catch(() => undefined);
        };
    }, [gameCode]);

    const gameCtx = spectatorCtx?.gameCtx;

    useEffect(() => {
        if (gameCtx && gameCtx.cardsOnTable?.length === 0 && gameCtx.currentPlayer) {
            firstPlayerInCurrentTake.current = gameCtx.currentPlayer.connectionId;
        }
    }, [gameCtx?.cardsOnTable, gameCtx?.currentPlayer]);

    return (
        <div className="h-screen w-full flex flex-col p-2 sm:p-3 gap-2 sm:gap-3">
            <div className="hud px-4 py-2 text-center text-sm font-medium text-brass-light">
                Oglądasz stół <span className="font-mono">{gameCode}</span>
                <span className="ml-3 text-paper/70">karty graczy są zakryte</span>
                <Link to="/" className="ml-4 text-paper underline underline-offset-2 hover:text-brass-light">
                    Wyjdź
                </Link>
            </div>

            {error && (
                <p className="text-wine-light text-center py-4">{error}</p>
            )}

            {!spectatorCtx && !error && (
                <p className="text-paper/70 text-center py-8">Łączenie...</p>
            )}

            {spectatorCtx && gameCtx && (
                <SpectatorTable
                    spectatorCtx={spectatorCtx}
                    firstPlayerInCurrentTake={firstPlayerInCurrentTake}
                    hideHands
                />
            )}
        </div>
    );
};

export default Watch;
