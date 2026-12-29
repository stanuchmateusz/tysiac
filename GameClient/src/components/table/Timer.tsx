import { createSignal, onCleanup, onMount } from "solid-js";
import { FiClock } from "../icons";

function formatTime(seconds: number) {
    const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
    const ss = String(seconds % 60).padStart(2, "0");
    return `${mm}:${ss}`;
}

const Timer = () => {
    const [timer, setTimer] = createSignal(0);
    const timerRef = { current: null } as { current: ReturnType<typeof setInterval> | null };

    onMount(() => {
        // Start timer on mount
        timerRef.current = setInterval(() => {
            setTimer(prev => prev + 1);
        }, 1000);
        // Cleanup on unmount
        onCleanup(() => {
            if (timerRef.current) clearInterval(timerRef.current);
        });
    });

    return (
        <span class="flex items-center gap-1.5 px-2.5 py-1 rounded bg-black/25 text-paper/80 text-sm font-semibold tabular-nums" title="Czas gry">
            <FiClock /> {formatTime(timer())}
        </span>
    );
};

export default Timer;
