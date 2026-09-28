import { useEffect, useRef, useState } from "react";
import { FiClock } from "react-icons/fi";

function formatTime(seconds: number) {
    const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
    const ss = String(seconds % 60).padStart(2, "0");
    return `${mm}:${ss}`;
}

const Timer = () => {
    const [timer, setTimer] = useState(0);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    useEffect(() => {
        // Start timer on mount
        timerRef.current = setInterval(() => {
            setTimer(prev => prev + 1);
        }, 1000);
        // Cleanup on unmount
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, []);

    return (
        <span className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-black/25 text-paper/80 text-sm font-semibold tabular-nums" title="Czas gry">
            <FiClock /> {formatTime(timer)}
        </span>
    );
};

export default Timer;
