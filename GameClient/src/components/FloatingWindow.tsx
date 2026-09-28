import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IoMdClose } from "react-icons/io";
import { FiMinus, FiPlus } from "react-icons/fi";

type Anchor = "center" | "top-left" | "top-right" | "bottom-center" | "left-center";

type FloatingWindowProps = {
    title: ReactNode;
    children: ReactNode;
    onClose?: () => void;
    /** Where the window appears the first time it is opened. */
    anchor?: Anchor;
    /** Remembers the dragged position for the session under this key. */
    storageKey?: string;
    width?: number;
    collapsible?: boolean;
    bodyClassName?: string;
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

const FloatingWindow = ({
    title,
    children,
    onClose,
    anchor = "center",
    storageKey,
    width = 420,
    collapsible = true,
    bodyClassName = "",
}: FloatingWindowProps) => {
    const ref = useRef<HTMLDivElement>(null);
    const drag = useRef<{ dx: number; dy: number; id: number } | null>(null);
    const [pos, setPos] = useState<Point | null>(null);
    const [z, setZ] = useState(() => ++topZ);
    const [collapsed, setCollapsed] = useState(false);

    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const { width: w, height: h } = el.getBoundingClientRect();
        const start = readStored(storageKey) ?? anchorPosition(anchor, w, h);
        setPos(clamp(start, w, h));
    }, []);

    useEffect(() => {
        const onResize = () => {
            const el = ref.current;
            if (!el) return;
            const { width: w, height: h } = el.getBoundingClientRect();
            setPos(p => (p ? clamp(p, w, h) : p));
        };
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, []);

    const bringToFront = useCallback(() => {
        if (z !== topZ) setZ(++topZ);
    }, [z]);

    const onPointerDown = (e: React.PointerEvent) => {
        if ((e.target as HTMLElement).closest("button") || !ref.current || !pos) return;
        drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y, id: e.pointerId };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: React.PointerEvent) => {
        const d = drag.current;
        const el = ref.current;
        if (!d || d.id !== e.pointerId || !el) return;
        const { width: w, height: h } = el.getBoundingClientRect();
        setPos(clamp({ x: e.clientX - d.dx, y: e.clientY - d.dy }, w, h));
    };

    const onPointerUp = (e: React.PointerEvent) => {
        if (!drag.current || drag.current.id !== e.pointerId) return;
        drag.current = null;
        if (storageKey && pos) sessionStorage.setItem("window:" + storageKey, JSON.stringify(pos));
    };

    return createPortal(
        <div
            ref={ref}
            className="window animate-fade-in"
            style={{
                width,
                left: pos?.x ?? 0,
                top: pos?.y ?? 0,
                zIndex: z,
                visibility: pos ? "visible" : "hidden",
            }}
            onPointerDownCapture={bringToFront}
            role="dialog"
        >
            <div
                className="window-header"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onDoubleClick={() => collapsible && setCollapsed(c => !c)}
            >
                <div className="window-title">{title}</div>
                {collapsible && (
                    <button
                        type="button"
                        className="window-control"
                        onClick={() => setCollapsed(c => !c)}
                        aria-label={collapsed ? "Rozwiń" : "Zwiń"}
                        title={collapsed ? "Rozwiń" : "Zwiń"}
                    >
                        {collapsed ? <FiPlus /> : <FiMinus />}
                    </button>
                )}
                {onClose && (
                    <button type="button" className="window-control" onClick={onClose} aria-label="Zamknij" title="Zamknij">
                        <IoMdClose size={18} />
                    </button>
                )}
            </div>
            {!collapsed && <div className={`window-body ${bodyClassName}`}>{children}</div>}
        </div>,
        document.body
    );
};

export default FloatingWindow;
