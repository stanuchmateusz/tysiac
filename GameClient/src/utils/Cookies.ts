import { createSignal, type Signal } from "solid-js";

export const musicVolumeCookieName = "musicVolume"
export const soundVolumeCookieName = "soundVolume"
export const musicMutedCookieName = "musicMuted"
export const soundMutedCookieName = "soundMuted"
export const userIdCookieName = "tysiac_userId"
export const userNicknameCookieName = "tysiac_nickname"
export const adminTokenCookieName = "tysiac_admin_token"
export const deckSkinCookieName = "deckSkin"
export const cardSizeCookieName = "cardSize"
export const userAvatarCookieName = "tysiac_avatar"
export const cardSortCookieName = "cardSort"

/** Counts changes of each cookie, so components that read one update when it is set. */
const versions = new Map<string, Signal<number>>();

const version = (name: string): Signal<number> => {
    let signal = versions.get(name);
    if (!signal) versions.set(name, (signal = createSignal(0)));
    return signal;
};

/**
 * What was set on this page. Browsers may refuse our cookies inside someone else's page, as in a Discord Activity.
 * Without this copy, code that reads a value, finds none and sets one would run in circles.
 */
const values = new Map<string, string>();

/** Whether the page runs in a frame, where only partitioned cookies are kept. */
const isFramed = window.self !== window.top && window.location.protocol === "https:";
const scope = isFramed ? "; SameSite=None; Secure; Partitioned" : "; SameSite=Lax";

/** Reactive: also tracks later `setCookie` calls. */
export const getCookie = (name: string): string | null => {
    version(name)[0]();
    const nameEQ = name + "=";
    const ca = document.cookie.split(';');
    for (let i = 0; i < ca.length; i++) {
        let c = ca[i];
        while (c.charAt(0) === ' ') c = c.substring(1, c.length);
        if (c.indexOf(nameEQ) === 0) return c.substring(nameEQ.length, c.length);
    }
    return values.get(name) ?? null;
};
export const setCookie = (name: string, value: string, days: number) => {
    let expires = "";
    if (days) {
        const date = new Date();
        date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
        expires = "; expires=" + date.toUTCString();
    }
    document.cookie = name + "=" + (value || "") + expires + "; path=/" + scope;
    values.set(name, value || "");
    version(name)[1]((n) => n + 1);
};

export const deleteCookie = (name: string) => {
    document.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/" + scope;
    values.delete(name);
    version(name)[1]((n) => n + 1);
};