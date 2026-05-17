import { useEffect, useRef, useState } from "react";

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
        <span className="flex items-center gap-1 backdrop-blur-md bg-slate-800/45 border border-slate-500/40 text-cyan-100 px-3 py-1.5 rounded-xl font-semibold shadow text-base">
            ⏱ <span>{formatTime(timer)}</span>
        </span>
    );
};

export default Timer;