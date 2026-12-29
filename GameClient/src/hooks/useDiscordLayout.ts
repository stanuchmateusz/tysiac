import { createSignal } from "solid-js";
import DiscordActivityService from "../services/DiscordActivityService";

const COMPACT_WIDTH = 520;
const COMPACT_HEIGHT = 650;

const [isEmbedded, setIsEmbedded] = createSignal(false);
const [isCompact, setIsCompact] = createSignal(false);

const update = () => {
    const embedded = DiscordActivityService.isEmbedded();
    setIsEmbedded(embedded);
    setIsCompact(embedded && (window.innerWidth < COMPACT_WIDTH || window.innerHeight < COMPACT_HEIGHT));
};
update();
window.addEventListener("resize", update);
window.addEventListener("discord-layout-change", update);

/** Whether we run inside Discord, and whether its window is small. */
export const useDiscordLayout = () => ({ isEmbedded, isCompact });
