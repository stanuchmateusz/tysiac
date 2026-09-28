import { useEffect, useState } from "react";
import { getCookie, setCookie, userAvatarCookieName } from "./Cookies";

// Artwork: Microsoft Fluent Emoji (MIT), see public/avatars/LICENSE.
export const AVATARS: { id: string; label: string }[] = [
    { id: "fox", label: "Lis" },
    { id: "bear", label: "Niedźwiedź" },
    { id: "wolf", label: "Wilk" },
    { id: "cat", label: "Kot" },
    { id: "dog", label: "Pies" },
    { id: "panda", label: "Panda" },
    { id: "koala", label: "Koala" },
    { id: "tiger", label: "Tygrys" },
    { id: "lion", label: "Lew" },
    { id: "cow", label: "Krowa" },
    { id: "pig", label: "Świnka" },
    { id: "boar", label: "Dzik" },
    { id: "frog", label: "Żaba" },
    { id: "monkey", label: "Małpa" },
    { id: "rabbit", label: "Królik" },
    { id: "mouse", label: "Mysz" },
    { id: "hamster", label: "Chomik" },
    { id: "hedgehog", label: "Jeż" },
    { id: "raccoon", label: "Szop" },
    { id: "badger", label: "Borsuk" },
    { id: "beaver", label: "Bóbr" },
    { id: "otter", label: "Wydra" },
    { id: "sloth", label: "Leniwiec" },
    { id: "polar-bear", label: "Miś polarny" },
    { id: "owl", label: "Sowa" },
    { id: "penguin", label: "Pingwin" },
    { id: "chicken", label: "Kura" },
    { id: "turtle", label: "Żółw" },
    { id: "horse", label: "Koń" },
    { id: "unicorn", label: "Jednorożec" },
];

const AVATAR_IDS = new Set(AVATARS.map(a => a.id));

export const isKnownAvatar = (id: string | null | undefined): id is string =>
    !!id && AVATAR_IDS.has(id);

export const avatarUrl = (id: string) => `/avatars/${id}.svg`;

const hashString = (value: string) => {
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
        hash = (hash * 31 + value.charCodeAt(i)) | 0;
    }
    return Math.abs(hash);
};

/** Picks the player's chosen avatar, or a stable one derived from the seed (e.g. bots, older clients). */
export const resolveAvatar = (avatar: string | null | undefined, seed: string) =>
    isKnownAvatar(avatar) ? avatar : AVATARS[hashString(seed) % AVATARS.length].id;

export const getSelectedAvatar = (): string => {
    const saved = getCookie(userAvatarCookieName);
    if (isKnownAvatar(saved)) return saved;
    const random = AVATARS[Math.floor(Math.random() * AVATARS.length)].id;
    setCookie(userAvatarCookieName, random, 365);
    return random;
};

const AVATAR_CHANGE_EVENT = "avatar-change";

export const setSelectedAvatar = (id: string) => {
    if (!isKnownAvatar(id)) return;
    setCookie(userAvatarCookieName, id, 365);
    window.dispatchEvent(new CustomEvent(AVATAR_CHANGE_EVENT, { detail: id }));
};

export const useSelectedAvatar = (): [string, (id: string) => void] => {
    const [avatar, setAvatar] = useState(getSelectedAvatar);

    useEffect(() => {
        const onChange = (e: Event) => setAvatar((e as CustomEvent<string>).detail);
        window.addEventListener(AVATAR_CHANGE_EVENT, onChange);
        return () => window.removeEventListener(AVATAR_CHANGE_EVENT, onChange);
    }, []);

    return [avatar, setSelectedAvatar];
};
