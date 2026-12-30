const assetsPath = import.meta.env.VITE_ASSETS_PATH || "/assets/";
const backendUrl = import.meta.env.VITE_BACKEND_URL as string | undefined;

const DECK_SKIN_CODES_KEY = "deckSkinCodes";

export type SkinCatalogEntry = {
    id: string;
    locked: boolean;
};

function apiBase(): string {
    if (!backendUrl) {
        throw new Error("VITE_BACKEND_URL is not defined");
    }
    return backendUrl.replace(/\/$/, "");
}

export function getStoredSkinCodes(): string[] {
    try {
        const raw = localStorage.getItem(DECK_SKIN_CODES_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
            .filter((c): c is string => typeof c === "string")
            .map((c) => c.trim())
            .filter((c) => c.length > 0);
    } catch {
        return [];
    }
}

export function saveStoredSkinCodes(codes: string[]): void {
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const code of codes) {
        const trimmed = code.trim();
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        unique.push(trimmed);
    }
    localStorage.setItem(DECK_SKIN_CODES_KEY, JSON.stringify(unique));
}

export function addStoredSkinCode(code: string): string[] {
    const next = [...getStoredSkinCodes(), code];
    saveStoredSkinCodes(next);
    return getStoredSkinCodes();
}

/** Physical custom decks present on the frontend (nginx / assets). */
export async function fetchPhysicalDeckSkins(): Promise<string[]> {
    const response = await fetch(`${assetsPath}skins.json`);
    if (!response.ok) {
        throw new Error("Failed to fetch skins.json");
    }
    const data = await response.json();
    if (!Array.isArray(data)) return [];
    return data.filter((s): s is string => typeof s === "string");
}

/** Which skins require a code (from backend SKIN_CODES). */
export async function fetchSkinCatalog(): Promise<SkinCatalogEntry[]> {
    const response = await fetch(`${apiBase()}/api/GameData/skins`);
    if (!response.ok) {
        throw new Error("Failed to fetch skin catalog");
    }
    const data = await response.json();
    const skins = data?.skins;
    if (!Array.isArray(skins)) return [{ id: "default", locked: false }];
    return skins.filter(
        (s: unknown): s is SkinCatalogEntry =>
            !!s &&
            typeof s === "object" &&
            typeof (s as SkinCatalogEntry).id === "string" &&
            typeof (s as SkinCatalogEntry).locked === "boolean"
    );
}

export async function unlockSkinCode(code: string): Promise<string> {
    const response = await fetch(`${apiBase()}/api/GameData/skins/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
    });
    if (!response.ok) {
        throw new Error("Invalid code");
    }
    const data = await response.json();
    if (typeof data?.skinId !== "string") {
        throw new Error("Invalid unlock response");
    }
    return data.skinId;
}

export async function resolveUnlockedSkins(codes: string[]): Promise<string[]> {
    const response = await fetch(`${apiBase()}/api/GameData/skins/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codes }),
    });
    if (!response.ok) {
        throw new Error("Failed to resolve skin codes");
    }
    const data = await response.json();
    if (!Array.isArray(data?.unlocked)) return [];
    return data.unlocked.filter((s: unknown): s is string => typeof s === "string");
}

/**
 * Skins the user may pick in the UI:
 * default + physical skins that are public (not in SKIN_CODES) or unlocked by stored codes.
 */
export async function getSelectableDeckSkins(): Promise<string[]> {
    const [physical, catalog, unlocked] = await Promise.all([
        fetchPhysicalDeckSkins().catch(() => [] as string[]),
        fetchSkinCatalog().catch(() => [{ id: "default", locked: false }] as SkinCatalogEntry[]),
        resolveUnlockedSkins(getStoredSkinCodes()).catch(() => [] as string[]),
    ]);

    const lockedIds = new Set(
        catalog.filter((s) => s.locked).map((s) => s.id.toLowerCase())
    );
    const unlockedSet = new Set(unlocked.map((s) => s.toLowerCase()));

    const selectable = new Set<string>(["default"]);
    for (const skin of physical) {
        const key = skin.toLowerCase();
        if (key === "default") continue;
        if (!lockedIds.has(key) || unlockedSet.has(key)) {
            selectable.add(skin);
        }
    }

    return Array.from(selectable);
}

/** @deprecated use getSelectableDeckSkins */
const getAvailableDeckSkins = getSelectableDeckSkins;
export default getAvailableDeckSkins;
