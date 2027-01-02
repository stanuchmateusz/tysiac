import { onCleanup } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { notify } from "../utils/notifications";
import type { Connection } from "./Connection";

const messages: Record<string, string> = {
    lobby: "Pokój wygasł po 24 godzinach bezczynności.",
    expired: "Gra wygasła po 24 godzinach bezczynności.",
    admin: "Administrator zakończył grę.",
};

export function useRoomClosed(code: () => string, menu = "/") {
    const navigate = useNavigate();
    return (connection: Connection) => {
        const close = (room: string, reason: string) => {
            if (room !== code()) return;
            navigate(menu, { replace: true });
            notify({ message: messages[reason] ?? "Stół jest już zamknięty." });
        };
        connection.on("RoomClosed", close);
        onCleanup(() => connection.off("RoomClosed", close));
        return close;
    };
}
