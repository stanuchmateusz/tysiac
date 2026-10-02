import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import GameService from "../services/GameService";
import type { AdminGameReplay } from "./Models";
import ReplayPlayer from "../components/ReplayPlayer";

const Replay = () => {
    const { gameId } = useParams<{ gameId: string }>();
    const [replay, setReplay] = useState<AdminGameReplay | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!gameId) return;
        let cancelled = false;

        const init = async () => {
            try {
                await GameService.ensureStarted();
                const data = await GameService.getFinishedReplay(gameId);
                if (!cancelled) setReplay(data);
            } catch (err) {
                const message = err instanceof Error ? err.message : "";
                if (!cancelled) setError(message || "Nie udało się otworzyć tej powtórki.");
            }
        };

        init();
        return () => {
            cancelled = true;
        };
    }, [gameId]);

    return (
        <div className="h-screen w-full flex flex-col p-2 sm:p-3 gap-2 sm:gap-3">
            {error && (
                <div className="text-center py-8">
                    <p className="text-wine-light mb-3">{error}</p>
                    <Link to="/" className="text-paper underline underline-offset-2">Wróć</Link>
                </div>
            )}

            {!replay && !error && (
                <p className="text-paper/70 text-center py-8">Wczytywanie powtórki...</p>
            )}

            {replay && (
                <ReplayPlayer
                    frames={replay.frames}
                    title={`Powtórka — ${replay.roomCode}`}
                    backHref="/"
                    backLabel="Strona główna"
                />
            )}
        </div>
    );
};

export default Replay;
