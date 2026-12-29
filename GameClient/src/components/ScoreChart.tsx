import { createSignal, createUniqueId, For, onCleanup, onMount, Show } from "solid-js";

export type ScoreSeries = { label: string; data: number[]; color: string };

const INK = "#2b241b";
const INK_MUTED = "#85765f";
const GRID = "rgba(205,187,148,0.6)";
const PADDING = { top: 34, right: 10, bottom: 42, left: 58 };
const TENSION = 0.3;

type Point = { x: number; y: number };

/** Round values for the axis, always including zero. */
const axisTicks = (values: number[], count = 6): number[] => {
    const [low, high] = [Math.min(0, ...values), Math.max(0, ...values)];
    const rough = (high - low || 10) / count;
    const power = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough)!;
    const ticks = [];
    for (let value = Math.floor(low / step) * step; value < high + step; value += step) ticks.push(Math.round(value));
    return ticks;
};

/** A smooth line through the points that never goes above or below the chart. */
const curve = (points: Point[], top: number, bottom: number): string => {
    const clamp = (y: number) => Math.min(Math.max(y, top), bottom);
    const control = (i: number, side: 1 | -1): Point => {
        const [before, at, after] = [points[i - 1] ?? points[i], points[i], points[i + 1] ?? points[i]];
        const near = side === 1 ? after : before;
        const total = Math.hypot(at.x - before.x, at.y - before.y) + Math.hypot(after.x - at.x, after.y - at.y) || 1;
        const share = (TENSION * Math.hypot(near.x - at.x, near.y - at.y)) / total;
        return { x: at.x + side * share * (after.x - before.x), y: clamp(at.y + side * share * (after.y - before.y)) };
    };
    return points
        .map((p, i) => {
            if (i === 0) return `M${p.x},${p.y}`;
            const [a, b] = [control(i - 1, 1), control(i, -1)];
            return `C${a.x},${a.y} ${b.x},${b.y} ${p.x},${p.y}`;
        })
        .join("");
};

/** Points of every player or team after each round. */
const ScoreChart = (props: { series: ScoreSeries[] }) => {
    let box!: HTMLDivElement;
    const id = createUniqueId();
    const [width, setWidth] = createSignal(440);
    const [hovered, setHovered] = createSignal<number | null>(null);
    onMount(() => {
        const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
        observer.observe(box);
        onCleanup(() => observer.disconnect());
    });

    const height = () => width() / 1.875;
    const rounds = () => props.series[0]?.data.length ?? 0;
    const ticks = () => axisTicks(props.series.flatMap((s) => s.data));
    const bottom = () => height() - PADDING.bottom;
    const x = (i: number) => PADDING.left + (i * (width() - PADDING.left - PADDING.right)) / Math.max(1, rounds() - 1);
    const y = (value: number) => {
        const [low, high] = [ticks()[0], ticks()[ticks().length - 1]];
        return bottom() - ((value - low) / (high - low)) * (bottom() - PADDING.top);
    };
    const points = (s: ScoreSeries) => s.data.map((value, i) => ({ x: x(i), y: y(value) }));
    /** Shows only as many round numbers as fit. */
    const labelStep = () => Math.max(1, Math.ceil((rounds() * 24) / (width() - PADDING.left)));

    const onMove = (e: PointerEvent) => {
        const left = e.clientX - box.getBoundingClientRect().left;
        const step = x(1) - x(0);
        setHovered(Math.min(rounds() - 1, Math.max(0, Math.round((left - PADDING.left) / step))));
    };

    return (
        <div ref={box} class="relative" onPointerMove={onMove} onPointerLeave={() => setHovered(null)}>
            <div class="absolute top-0 inset-x-0 flex justify-center gap-3 text-[13px] font-bold leading-none" style={{ color: INK }}>
                <For each={props.series}>
                    {(s) => (
                        <span class="flex items-center gap-1.5 min-w-0">
                            <span class="w-3.5 h-3 shrink-0 border-[3px]" style={{ "border-color": s.color, background: `${s.color}1f` }} />
                            <span class="truncate">{s.label}</span>
                        </span>
                    )}
                </For>
            </div>
            <svg width={width()} height={height()} class="block" role="img" aria-labelledby={id} font-size="12" fill={INK_MUTED}>
                <title id={id}>Wykres punktów w kolejnych rundach</title>
                <For each={ticks()}>
                    {(tick) => (
                        <>
                            <line x1={PADDING.left} x2={width() - PADDING.right} y1={y(tick)} y2={y(tick)} stroke={GRID} />
                            <text x={PADDING.left - 8} y={y(tick)} text-anchor="end" dominant-baseline="central">{tick}</text>
                        </>
                    )}
                </For>
                <For each={Array.from({ length: rounds() }, (_, i) => i)}>
                    {(i) => (
                        <Show when={i % labelStep() === 0}>
                            <line x1={x(i)} x2={x(i)} y1={PADDING.top} y2={bottom()} stroke={GRID} />
                            <text x={x(i)} y={bottom() + 16} text-anchor="middle">{i + 1}</text>
                        </Show>
                    )}
                </For>
                <text x={(PADDING.left + width()) / 2} y={height() - 4} text-anchor="middle" font-weight="bold">Runda</text>
                <text transform={`translate(12 ${(PADDING.top + bottom()) / 2}) rotate(-90)`} text-anchor="middle" font-weight="bold">Punkty</text>
                <For each={props.series}>
                    {(s) => {
                        const line = () => curve(points(s), PADDING.top, bottom());
                        return (
                            <>
                                <path d={`${line()}L${x(rounds() - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={s.color} fill-opacity="0.12" />
                                <path d={line()} fill="none" stroke={s.color} stroke-width="3" />
                                <For each={points(s)}>
                                    {(p, i) => <circle cx={p.x} cy={p.y} r={hovered() === i() ? 5 : 3} fill={s.color} />}
                                </For>
                            </>
                        );
                    }}
                </For>
            </svg>
            <Show when={hovered() !== null}>
                <div
                    class="absolute z-10 pointer-events-none rounded border border-brass-dark bg-felt-950/95 text-paper text-xs p-2.5 whitespace-nowrap"
                    style={{
                        top: `${PADDING.top}px`,
                        left: `${x(hovered()!)}px`,
                        transform: x(hovered()!) > width() / 2 ? "translateX(calc(-100% - 10px))" : "translateX(10px)",
                    }}
                >
                    <div class="font-bold mb-1">Runda {hovered()! + 1}</div>
                    <For each={props.series}>
                        {(s) => (
                            <div class="flex items-center gap-1.5 tabular-nums">
                                <span class="w-2.5 h-2.5" style={{ background: s.color }} />
                                {s.label}: {s.data[hovered()!]}
                            </div>
                        )}
                    </For>
                </div>
            </Show>
        </div>
    );
};

export default ScoreChart;
