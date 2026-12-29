import { createSignal, type JSX, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { FiMinus, FiPlus, IoMdClose } from "./icons";

type Anchor = "center" | "top-left" | "top-right" | "bottom-center" | "left-center";

type FloatingWindowProps = {
    title: JSX.Element;
    children: JSX.Element;
    onClose?: () => void;
    /** Where the window appears the first time it is opened. */
    anchor?: Anchor;
    /** Remembers the dragged position for the session under this key. */
    storageKey?: string;
    width?: number;
    collapsible?: boolean;
    bodyClass?: string;
};

type Point = { x: number; y: number };

const MARGIN = 8;
const MIN_VISIBLE = 64;

let topZ = 60;

const clamp = (pos: Point, w: number, h: number): Point => ({
    x: Math.min(Math.max(pos.x, MIN_VISIBLE - w), window.innerWidth - MIN_VISIBLE),
    y: Math.min(Math.max(pos.y, MARGIN), window.innerHeight - Math.min(h, 48)),
});

const anchorPosition = (anchor: Anchor, w: number, h: number): Point => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    switch (anchor) {
        case "top-left":
            return { x: 16, y: 88 };
        case "top-right":
            return { x: vw - w - 16, y: 88 };
        case "left-center":
            return { x: 16, y: (vh - h) / 2 };
        case "bottom-center":
            return { x: (vw - w) / 2, y: vh - h - Math.min(260, vh * 0.3) };
        default:
            return { x: (vw - w) / 2, y: (vh - h) / 2 };
    }
};

const readStored = (key?: string): Point | null => {
    if (!key) return null;
    try {
        const raw = sessionStorage.getItem("window:" + key);
        return raw ? (JSON.parse(raw) as Point) : null;
    } catch {
        return null;
    }
};

const FloatingWindow = (props: FloatingWindowProps) => {
    let ref!: HTMLDivElement;
    let drag: { dx: number; dy: number; id: number } | null = null;
    const [pos, setPos] = createSignal<Point | null>(null);
    const [z, setZ] = createSignal(++topZ);
    const [collapsed, setCollapsed] = createSignal(false);

    onMount(() => {
        const { width: w, height: h } = ref.getBoundingClientRect();
        setPos(clamp(readStored(props.storageKey) ?? anchorPosition(props.anchor ?? "center", w, h), w, h));
    });

    onMount(() => {
        const onResize = () => {
            const { width: w, height: h } = ref.getBoundingClientRect();
            setPos(p => (p ? clamp(p, w, h) : p));
        };
        window.addEventListener("resize", onResize);
        onCleanup(() => window.removeEventListener("resize", onResize));
    });

    const bringToFront = () => {
        if (z() !== topZ) setZ(++topZ);
    };

    const onPointerDown = (e: PointerEvent) => {
        const at = pos();
        if ((e.target as HTMLElement).closest("button") || !at) return;
        drag = { dx: e.clientX - at.x, dy: e.clientY - at.y, id: e.pointerId };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
        const d = drag;
        if (!d || d.id !== e.pointerId) return;
        const { width: w, height: h } = ref.getBoundingClientRect();
        setPos(clamp({ x: e.clientX - d.dx, y: e.clientY - d.dy }, w, h));
    };

    const onPointerUp = (e: PointerEvent) => {
        if (drag?.id !== e.pointerId) return;
        drag = null;
        if (props.storageKey && pos()) sessionStorage.setItem("window:" + props.storageKey, JSON.stringify(pos()));
    };

    return <Portal>
        <div
            ref={ref}
            class="window animate-fade-in"
            style={{
                width: `${props.width ?? 420}px`,
                left: `${pos()?.x ?? 0}px`,
                top: `${pos()?.y ?? 0}px`,
                "z-index": z(),
                visibility: pos() ? "visible" : "hidden",
            }}
            on:pointerdown={{ handleEvent: bringToFront, capture: true }}
            role="dialog"
        >
            <div
                class="window-header"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onDblClick={() => (props.collapsible ?? true) && setCollapsed(c => !c)}
            >
                <div class="window-title">{props.title}</div>
                {(props.collapsible ?? true) && (
                    <button
                        type="button"
                        class="window-control"
                        onClick={() => setCollapsed(c => !c)}
                        aria-label={collapsed() ? "Rozwiń" : "Zwiń"}
                        title={collapsed() ? "Rozwiń" : "Zwiń"}
                    >
                        {collapsed() ? <FiPlus /> : <FiMinus />}
                    </button>
                )}
                {props.onClose && (
                    <button type="button" class="window-control" onClick={props.onClose} aria-label="Zamknij" title="Zamknij">
                        <IoMdClose size={18} />
                    </button>
                )}
            </div>
            {!collapsed() && <div class={`window-body ${(props.bodyClass ?? "")}`}>{props.children}</div>}
        </div>
    </Portal>;
};

export default FloatingWindow;
