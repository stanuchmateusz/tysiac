import { useEffect, useState } from "react";
import DiscordActivityService from "../services/DiscordActivityService";

const COMPACT_WIDTH = 520;
const COMPACT_HEIGHT = 650;

export function useDiscordLayout() {
    const [isEmbedded, setIsEmbedded] = useState(DiscordActivityService.isEmbedded());
    const [isCompact, setIsCompact] = useState(false);

    useEffect(() => {
        const update = () => {
            const embedded = DiscordActivityService.isEmbedded();
            setIsEmbedded(embedded);
            setIsCompact(
                embedded &&
                (window.innerWidth < COMPACT_WIDTH || window.innerHeight < COMPACT_HEIGHT)
            );
        };

        update();
        window.addEventListener("resize", update);
        window.addEventListener("discord-layout-change", update);
        return () => {
            window.removeEventListener("resize", update);
            window.removeEventListener("discord-layout-change", update);
        };
    }, []);

    return { isEmbedded, isCompact };
}
