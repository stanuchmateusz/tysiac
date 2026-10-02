import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import AdminService from "../services/AdminService";
import type { AdminGameReplay } from "./Models";
import { adminTokenCookieName, getCookie } from "../utils/Cookies";
import SpectatorTable from "../components/table/SpectatorTable";
import {
    FaPause,
    FaPlay,
    FaStepBackward,
    FaStepForward,
} from "react-icons/fa";

const SPEEDS = [0.5, 1, 2, 4] as const;
const MAX_GAP_MS = 1500;
const DEFAULT_GAP_MS = 400;

const AdminReplay = () => {
    const navigate = useNavigate();
    const { gameId } = useParams<{ gameId: string }>();
    const [replay, setReplay] = useState<AdminGameReplay | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [frameIndex, setFrameIndex] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(1);
    const leaderRef = useRef<string | null>(null);
    const speedRef = useRef(1);

    useEffect(() => {
        speedRef.current = speed;
    }, [speed]);

    useEffect(() => {
        const token = getCookie(adminTokenCookieName);
        if (!token || !gameId) {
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
                const data = await AdminService.getGameReplay(token, gameId);
                setReplay(data);
                setFrameIndex(0);
            } catch {
                setError("Replay not found");
            }
        };

        init();
    }, [gameId, navigate]);

    useEffect(() => {
        if (!playing || !replay) return;
        if (frameIndex >= replay.frames.length - 1) {
            setPlaying(false);
            return;
        }
        const current = replay.frames[frameIndex];
        const next = replay.frames[frameIndex + 1];
        const raw = new Date(next.ts).getTime() - new Date(current.ts).getTime();
        const gap = raw <= 0 ? DEFAULT_GAP_MS : Math.min(raw, MAX_GAP_MS);
        const timeout = window.setTimeout(() => {
            setFrameIndex((index) => index + 1);
        }, gap / speedRef.current);
        return () => window.clearTimeout(timeout);
    }, [playing, replay, speed, frameIndex]);

    const frame = replay?.frames[frameIndex] ?? null;
    if (frame) {
        leaderRef.current = frame.leaderConnectionId;
    }

    const lastIndex = replay ? Math.max(0, replay.frames.length - 1) : 0;

    const pauseAndSet = (index: number) => {
        setPlaying(false);
        setFrameIndex(Math.max(0, Math.min(lastIndex, index)));
    };

    return (
        <div className="h-screen w-full flex flex-col p-2 sm:p-3 gap-2 sm:gap-3">
            <div className="hud px-4 py-2 text-center text-sm font-medium text-brass-light">
                Replay — <span className="font-mono">{replay?.roomCode ?? gameId}</span>
                {replay && replay.frames[replay.frames.length - 1]?.eventType !== "game_end" && (
                    <span className="ml-3 text-brass-light/80">Unfinished — log stops before game over</span>
                )}
                <Link to="/sys/panel" className="ml-4 text-paper underline underline-offset-2 hover:text-brass-light">
                    Back to panel
                </Link>
            </div>

            {error && (
                <p className="text-wine-light text-center py-4">{error}</p>
            )}

            {!replay && !error && (
                <p className="text-paper/70 text-center py-8">Loading replay...</p>
            )}

            {replay && frame && (
                <>
                    <SpectatorTable
                        spectatorCtx={frame.spectator}
                        firstPlayerInCurrentTake={leaderRef}
                    />
                    <div className="hud px-4 py-3 flex flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                className="btn btn-secondary btn-icon"
                                title="Previous"
                                onClick={() => pauseAndSet(frameIndex - 1)}
                                disabled={frameIndex <= 0}
                            >
                                <FaStepBackward />
                            </button>
                            <button
                                type="button"
                                className="btn btn-secondary btn-icon"
                                title={playing ? "Pause" : "Play"}
                                onClick={() => {
                                    if (frameIndex >= lastIndex) {
                                        setFrameIndex(0);
                                        setPlaying(true);
                                        return;
                                    }
                                    setPlaying((value) => !value);
                                }}
                            >
                                {playing ? <FaPause /> : <FaPlay />}
                            </button>
                            <button
                                type="button"
                                className="btn btn-secondary btn-icon"
                                title="Next"
                                onClick={() => pauseAndSet(frameIndex + 1)}
                                disabled={frameIndex >= lastIndex}
                            >
                                <FaStepForward />
                            </button>
                            <input
                                type="range"
                                min={0}
                                max={lastIndex}
                                value={frameIndex}
                                onChange={(e) => pauseAndSet(Number(e.target.value))}
                                className="flex-1 min-w-[120px]"
                            />
                            <span className="tabular-nums text-paper/80 text-sm whitespace-nowrap">
                                {frameIndex + 1} / {replay.frames.length}
                            </span>
                            <div className="flex gap-1">
                                {SPEEDS.map((value) => (
                                    <button
                                        key={value}
                                        type="button"
                                        className={`btn btn-sm ${speed === value ? "btn-primary" : "btn-secondary"}`}
                                        onClick={() => setSpeed(value)}
                                    >
                                        {value}×
                                    </button>
                                ))}
                            </div>
                        </div>
                        <p className="text-sm text-paper/90">
                            {frame.caption}
                            <span className="text-paper/50 ml-2">
                                round {frame.roundIdx + 1}
                            </span>
                        </p>
                    </div>
                </>
            )}
        </div>
    );
};

export default AdminReplay;
