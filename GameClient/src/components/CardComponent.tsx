import type { JSX } from "solid-js";
import { cardSizeCookieName, deckSkinCookieName, getCookie } from "../utils/Cookies";
import { CARD_RANKS, SUIT_ICONS } from "../utils/CardUtils";
import type { Card } from "../pages/Models";

const CUSTOM_DECKS_PATH = `${import.meta.env.VITE_ASSETS_PATH || "/assets/"}custom/`;

/** Built files have a hash in the name, so browsers keep them for good. */
const DEFAULT_DECK = import.meta.glob<string>("../assets/cards/*.svg", { eager: true, query: "?url", import: "default" });

const CARD_SIZE: Record<string, string> = {
    xs: "w-12 h-17",
    s: "w-14 h-20",
    m: "w-16 h-24",
    l: "w-22 h-32",
    xl: "w-24 h-34",
    xxl: "w-28 h-40",
    xxxl: "w-32 h-44",
};

/** Cards shown next to players, smaller than the ones on the table. */
export const SMALL_CARD_SIZE: Record<string, string> = {
    xs: "w-8 h-11",
    s: "w-9 h-13",
    m: "w-10 h-14",
    l: "w-12 h-17",
    xl: "w-14 h-20",
    xxl: "w-16 h-22",
    xxxl: "w-18 h-24",
};

export const cardSize = () => getCookie(cardSizeCookieName) || "m";

const cardPath = (shortName: string) => {
    const skin = getCookie(deckSkinCookieName) || "default";
    return skin === "default" ? DEFAULT_DECK[`../assets/cards/${shortName}.svg`] : `${CUSTOM_DECKS_PATH}${skin}/${shortName}.svg`;
};

/** Fetches the whole deck ahead of time, so cards never appear blank. */
export const preloadDeck = () => {
    for (const suit of "SCHD") {
        for (const rank of ["A", "K", "Q", "J", "10", "9"]) new Image().src = cardPath(rank + suit);
    }
};

type CardProps = {
    ref?: HTMLImageElement | ((element: HTMLImageElement) => void);
    card: Card;
    style?: JSX.CSSProperties;
    cardSizeRecord?: Record<string, string>;
};

const CardComponent = (props: CardProps) => {
    const size = () => {
        const sizes = props.cardSizeRecord ?? CARD_SIZE;
        return sizes[cardSize()] || sizes["m"];
    };
    return (
        <img
            ref={props.ref}
            src={cardPath(props.card.shortName)}
            alt={`${CARD_RANKS[props.card.rank]} ${SUIT_ICONS[props.card.suit]}`}
            style={props.style}
            draggable={false}
            class={`${size()} drop-shadow-lg rounded-md`}
        />
    );
};

export default CardComponent;
