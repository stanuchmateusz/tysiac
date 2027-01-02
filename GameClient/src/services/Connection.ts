import { createSignal } from "solid-js";

export type ConnectionState = "Disconnected" | "Connecting" | "Connected" | "Reconnecting";

type Handler = (...args: any[]) => void;
type Pending = { resolve: (value: any) => void; reject: (error: Error) => void };

/** One message from the server. `c` greets us, `e` is an event, `i` answers a call, `{}` is a heartbeat. */
type Message = { c?: string; e?: string; a?: unknown[]; i?: number; r?: unknown; x?: string };

const RETRY_DELAYS = [0, 500, 1000, 2000, 5000, 10_000];
const CONNECT_TIMEOUT = 10_000;
/** The server says something at least every 15 seconds. */
const SILENCE_LIMIT = 35_000;

/** WebSocket to the game hub: calls with answers, events, and coming back after a lost connection. */
export class Connection {
    state: ConnectionState = "Disconnected";
    private readonly url: string;
    private socket: WebSocket | null = null;
    private handlers = new Map<string, Set<Handler>>();
    private pending = new Map<number, Pending>();
    private nextId = 1;
    private retries = 0;
    private retryTimer?: number;
    private silenceTimer?: number;
    private opening: Pending | null = null;
    private id = createSignal<string | null>(null);

    constructor(backendUrl: string, userId?: string | null, viewer = false) {
        const url = new URL(`${backendUrl.replace(/\/$/, "")}/gameHub`, window.location.href);
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        if (userId) url.searchParams.set("userId", userId);
        if (viewer) url.searchParams.set("viewer", "true");
        this.url = url.href;
    }

    /** Our id on the server. Changes after a reconnect. Reactive. */
    get connectionId(): string | null {
        return this.id[0]();
    }

    start(): Promise<void> {
        if (this.state !== "Disconnected") return Promise.reject(new Error("Already started"));
        this.state = "Connecting";
        return new Promise((resolve, reject) => {
            this.opening = { resolve, reject };
            this.open();
        });
    }

    async stop(): Promise<void> {
        this.state = "Disconnected";
        clearTimeout(this.retryTimer);
        window.removeEventListener("online", this.retryNow);
        this.dropSocket();
    }

    on(event: string, handler: Handler) {
        const handlers = this.handlers.get(event) ?? new Set();
        this.handlers.set(event, handlers.add(handler));
    }

    /** Without a handler removes all of them. */
    off(event: string, handler?: Handler) {
        if (handler) this.handlers.get(event)?.delete(handler);
        else this.handlers.delete(event);
    }

    invoke<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
        const socket = this.socket;
        if (this.state !== "Connected" || !socket) return Promise.reject(new Error("Brak połączenia z serwerem"));
        return new Promise((resolve, reject) => {
            const id = this.nextId++;
            this.pending.set(id, { resolve, reject });
            socket.send(JSON.stringify({ i: id, m: method, a: args }));
        });
    }

    private open() {
        const socket = new WebSocket(this.url);
        this.socket = socket;
        this.expectMessage(CONNECT_TIMEOUT);
        socket.onmessage = (event) => {
            this.expectMessage(SILENCE_LIMIT);
            this.receive(JSON.parse(event.data));
        };
        socket.onclose = () => this.lost();
    }

    private expectMessage(within: number) {
        clearTimeout(this.silenceTimer);
        this.silenceTimer = window.setTimeout(() => this.lost(), within);
    }

    private receive(message: Message) {
        if (message.e !== undefined) {
            for (const handler of [...(this.handlers.get(message.e) ?? [])]) {
                try {
                    handler(...(message.a ?? []));
                } catch (error) {
                    console.error(`Handler of ${message.e} failed:`, error);
                }
            }
        } else if (message.i !== undefined) {
            const call = this.pending.get(message.i);
            this.pending.delete(message.i);
            if (message.x !== undefined) call?.reject(new Error(message.x));
            else call?.resolve(message.r);
        } else if (message.c !== undefined) {
            this.state = "Connected";
            this.retries = 0;
            this.id[1](message.c);
            this.opening?.resolve(undefined);
            this.opening = null;
        }
    }

    private dropSocket() {
        this.id[1](null);
        clearTimeout(this.silenceTimer);
        if (this.socket) {
            this.socket.onclose = this.socket.onmessage = null;
            this.socket.close();
            this.socket = null;
        }
        const error = new Error("Połączenie z serwerem zostało przerwane");
        const waiting = [...this.pending.values()];
        this.pending.clear();
        if (this.opening) waiting.push(this.opening);
        this.opening = null;
        waiting.forEach((call) => call.reject(error));
    }

    private lost() {
        const started = this.state === "Connected" || this.state === "Reconnecting";
        this.dropSocket();
        if (!started) {
            this.state = "Disconnected";
            return;
        }
        this.state = "Reconnecting";
        const delay = RETRY_DELAYS[Math.min(this.retries++, RETRY_DELAYS.length - 1)];
        // Spread out players who all lost the same server.
        this.retryTimer = window.setTimeout(this.retryNow, delay * (0.75 + Math.random() / 2));
        window.addEventListener("online", this.retryNow, { once: true });
    }

    private retryNow = () => {
        clearTimeout(this.retryTimer);
        window.removeEventListener("online", this.retryNow);
        if (this.state === "Reconnecting" && !this.socket) this.open();
    };
}
