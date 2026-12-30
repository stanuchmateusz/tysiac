import { watch } from "../utils/watch";
import { createMemo, createSignal, onCleanup } from "solid-js";
import { A } from "@solidjs/router";
import type { AdminReplayFrame } from "../pages/Models";
import SpectatorTable from "./table/SpectatorTable";
import {
    FaPause,
    FaPlay,
    FaStepBackward,
    FaStepForward,
} from "./icons";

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

const ReplayPlayer = (props: ReplayPlayerProps) => {
    const [frameIndex, setFrameIndex] = createSignal(0);
    const [playing, setPlaying] = createSignal(false);
    const [speed, setSpeed] = createSignal(1);

    watch(() => [props.frames], () => {
        setFrameIndex(0);
        setPlaying(false);
    });

    const lastIndex = () => Math.max(0, props.frames.length - 1);

    watch(() => [playing(), props.frames, speed(), frameIndex(), lastIndex()], () => {
        if (!playing()) return;
        if (frameIndex() >= lastIndex()) {
            setPlaying(false);
            return;
        }
        const current = props.frames[frameIndex()];
        const next = props.frames[frameIndex() + 1];
        const raw = new Date(next.ts).getTime() - new Date(current.ts).getTime();
        const gap = raw <= 0 ? DEFAULT_GAP_MS : Math.min(raw, MAX_GAP_MS);
        const timeout = window.setTimeout(() => {
            setFrameIndex((index) => index + 1);
        }, gap / speed());
        onCleanup(() => window.clearTimeout(timeout));
    });

    const frame = () => props.frames[frameIndex()] ?? null;

    const pauseAndSet = (index: number) => {
        setPlaying(false);
        setFrameIndex(Math.max(0, Math.min(lastIndex(), index)));
    };

    const rounds = createMemo(() => [...new Set(props.frames.map((item) => item.roundIdx))]);

    const history = () => frame()?.scoreHistory ?? {};
    const historyEntries = () => Object.entries(history()).filter(([, scores]) => scores.length > 0);

    return (
        <>
            <div class="hud px-4 py-2 text-center text-sm font-medium text-brass-light">
                {props.title}
                {props.unfinishedNote && (
                    <span class="ml-3 text-brass-light/80">{props.unfinishedNote}</span>
                )}
                {props.backHref && props.backLabel && (
                    <A href={props.backHref} class="ml-4 text-paper underline underline-offset-2 hover:text-brass-light">
                        {props.backLabel}
                    </A>
                )}
            </div>

            {frame() && (
                <>
                    <SpectatorTable
                        spectatorCtx={frame().spectator}
                        leaderId={frame().leaderConnectionId}
                        hideHands={(props.hideHands ?? false)}
                    />
                    <div class="hud px-4 py-3 flex flex-col gap-2">
                        {rounds().length > 1 && (
                            <div class="flex flex-wrap gap-1">
                                {rounds().map((roundIdx) => (
                                    <button
                                        type="button"
                                        class={`btn btn-sm ${frame().roundIdx === roundIdx ? "btn-primary" : "btn-secondary"}`}
                                        onClick={() => pauseAndSet(props.frames.findIndex((item) => item.roundIdx === roundIdx))}
                                    >
                                        R{roundIdx + 1}
                                    </button>
                                ))}
                            </div>
                        )}
                        {historyEntries().length > 0 && (
                            <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-paper/80">
                                {historyEntries().map(([team, scores]) => (
                                    <span>
                                        <span class="text-paper/55">{teamLabel(team)}:</span>
                                        <span class="ml-2 tabular-nums">{scores.join(" → ")}</span>
                                    </span>
                                ))}
                            </div>
                        )}
                        <div class="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                class="btn btn-secondary btn-icon"
                                title="Previous"
                                onClick={() => pauseAndSet(frameIndex() - 1)}
                                disabled={frameIndex() <= 0}
                            >
                                <FaStepBackward />
                            </button>
                            <button
                                type="button"
                                class="btn btn-secondary btn-icon"
                                title={playing() ? "Pause" : "Play"}
                                onClick={() => {
                                    if (frameIndex() >= lastIndex()) {
                                        setFrameIndex(0);
                                        setPlaying(true);
                                        return;
                                    }
                                    setPlaying((value) => !value);
                                }}
                            >
                                {playing() ? <FaPause /> : <FaPlay />}
                            </button>
                            <button
                                type="button"
                                class="btn btn-secondary btn-icon"
                                title="Next"
                                onClick={() => pauseAndSet(frameIndex() + 1)}
                                disabled={frameIndex() >= lastIndex()}
                            >
                                <FaStepForward />
                            </button>
                            <input
                                type="range"
                                min={0}
                                max={lastIndex()}
                                value={frameIndex()}
                                onInput={(e) => pauseAndSet(Number(e.target.value))}
                                class="flex-1 min-w-[120px]"
                            />
                            <span class="tabular-nums text-paper/80 text-sm whitespace-nowrap">
                                {frameIndex() + 1} / {props.frames.length}
                            </span>
                            <div class="flex gap-1">
                                {SPEEDS.map((value) => (
                                    <button
                                        type="button"
                                        class={`btn btn-sm ${speed() === value ? "btn-primary" : "btn-secondary"}`}
                                        onClick={() => setSpeed(value)}
                                    >
                                        {value}×
                                    </button>
                                ))}
                            </div>
                        </div>
                        <p class="text-sm text-paper/90">
                            {frame().caption}
                            <span class="text-paper/50 ml-2">
                                round {frame().roundIdx + 1}
                            </span>
                        </p>
                    </div>
                </>
            )}
        </>
    );
};

export default ReplayPlayer;
