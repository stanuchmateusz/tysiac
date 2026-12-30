import { Connection } from "./Connection";

const url = import.meta.env.VITE_BACKEND_URL;
if (!url) {
    throw new Error("BACKEND_URL is not defined");
}

/**
 * A connection for someone who only looks: at a table, a replay or the admin panel. The server does not
 * recognise the player behind it, so it never takes over their seat in a game open elsewhere.
 */
export const createViewer = () => new Connection(url, null, true);
