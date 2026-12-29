import { watch } from "../utils/watch";
import { createSignal, onCleanup } from "solid-js";
import { A, useParams } from "@solidjs/router";
import GameService from "../services/GameService";
import type { AdminGameReplay } from "./Models";
import ReplayPlayer from "../components/ReplayPlayer";

const Replay = () => {
    const params = useParams<{ gameId: string }>();
    const [replay, setReplay] = createSignal<AdminGameReplay | null>(null);
    const [error, setError] = createSignal<string | null>(null);

    watch(() => [params.gameId], () => {
        if (!params.gameId) return;
        let cancelled = false;

        const init = async () => {
            try {
                await GameService.ensureStarted();
                const data = await GameService.getFinishedReplay(params.gameId);
                if (!cancelled) setReplay(data);
            } catch (err) {
                const message = err instanceof Error ? err.message : "";
                if (!cancelled) setError(message || "Nie udało się otworzyć tej powtórki.");
            }
        };

        init();
        onCleanup(() => {
            cancelled = true;
        });
    });

    return (
        <div class="h-screen w-full flex flex-col p-2 sm:p-3 gap-2 sm:gap-3">
            {error() && (
                <div class="text-center py-8">
                    <p class="text-wine-light mb-3">{error()}</p>
                    <A href="/" class="text-paper underline underline-offset-2">Wróć</A>
                </div>
            )}

            {!replay() && !error() && (
                <p class="text-paper/70 text-center py-8">Wczytywanie powtórki...</p>
            )}

            {replay() && (
                <ReplayPlayer
                    frames={replay()!.frames}
                    title={`Powtórka — ${replay()!.roomCode}`}
                    backHref="/"
                    backLabel="Strona główna"
                />
            )}
        </div>
    );
};

export default Replay;
