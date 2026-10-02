import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { AdminReplayFrame } from "../pages/Models";
import SpectatorTable from "./table/SpectatorTable";
import {
    FaPause,
    FaPlay,
    FaStepBackward,
    FaStepForward,
} from "react-icons/fa";

const SPEEDS = [0.5, 1, 2, 4] as const;
const MAX_GAP_MS = 1500;
const DEFAULT_GAP_MS = 400;

type ReplayPlayerProps = {
    frames: AdminReplayFrame[];
    title: string;
    backHref?: string;
    backLabel?: string;
    unfinishedNote?: string | null;
    hideHands?: boolean;
};

function teamLabel(key: string): string {
    const match = /^Team(\d+)$/.exec(key);
    return match ? `Team ${match[1]}` : key;
}

const ReplayPlayer = ({ frames, title, backHref, backLabel, unfinishedNote, hideHands = false }: ReplayPlayerProps) => {
    const [frameIndex, setFrameIndex] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(1);
    const leaderRef = useRef<string | null>(null);
    const speedRef = useRef(1);

    useEffect(() => {
        speedRef.current = speed;
    }, [speed]);

    useEffect(() => {
        setFrameIndex(0);
        setPlaying(false);
    }, [frames]);

    const lastIndex = Math.max(0, frames.length - 1);

    useEffect(() => {
        if (!playing) return;
        if (frameIndex >= lastIndex) {
            setPlaying(false);
            return;
        }
        const current = frames[frameIndex];
        const next = frames[frameIndex + 1];
        const raw = new Date(next.ts).getTime() - new Date(current.ts).getTime();
        const gap = raw <= 0 ? DEFAULT_GAP_MS : Math.min(raw, MAX_GAP_MS);
        const timeout = window.setTimeout(() => {
            setFrameIndex((index) => index + 1);
        }, gap / speedRef.current);
        return () => window.clearTimeout(timeout);
    }, [playing, frames, speed, frameIndex, lastIndex]);

    const frame = frames[frameIndex] ?? null;
    if (frame) {
        leaderRef.current = frame.leaderConnectionId;
    }

    const pauseAndSet = (index: number) => {
        setPlaying(false);
        setFrameIndex(Math.max(0, Math.min(lastIndex, index)));
    };

    const rounds = frames.reduce<number[]>((acc, item) => {
        if (acc.length === 0 || acc[acc.length - 1] !== item.roundIdx) acc.push(item.roundIdx);
        return acc;
    }, []);

    const history = frame?.scoreHistory ?? {};
    const historyEntries = Object.entries(history).filter(([, scores]) => scores.length > 0);

    return (
        <>
            <div className="hud px-4 py-2 text-center text-sm font-medium text-brass-light">
                {title}
                {unfinishedNote && (
                    <span className="ml-3 text-brass-light/80">{unfinishedNote}</span>
                )}
                {backHref && backLabel && (
                    <Link to={backHref} className="ml-4 text-paper underline underline-offset-2 hover:text-brass-light">
                        {backLabel}
                    </Link>
                )}
            </div>

            {frame && (
                <>
                    <SpectatorTable
                        spectatorCtx={frame.spectator}
                        firstPlayerInCurrentTake={leaderRef}
                        hideHands={hideHands}
                    />
                    <div className="hud px-4 py-3 flex flex-col gap-2">
                        {rounds.length > 1 && (
                            <div className="flex flex-wrap gap-1">
                                {rounds.map((roundIdx) => (
                                    <button
                                        key={roundIdx}
                                        type="button"
                                        className={`btn btn-sm ${frame.roundIdx === roundIdx ? "btn-primary" : "btn-secondary"}`}
                                        onClick={() => pauseAndSet(frames.findIndex((item) => item.roundIdx === roundIdx))}
                                    >
                                        R{roundIdx + 1}
                                    </button>
                                ))}
                            </div>
                        )}
                        {historyEntries.length > 0 && (
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-paper/80">
                                {historyEntries.map(([team, scores]) => (
                                    <span key={team}>
                                        <span className="text-paper/55">{teamLabel(team)}:</span>
                                        <span className="ml-2 tabular-nums">{scores.join(" → ")}</span>
                                    </span>
                                ))}
                            </div>
                        )}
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
                                {frameIndex + 1} / {frames.length}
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
        </>
    );
};

export default ReplayPlayer;
