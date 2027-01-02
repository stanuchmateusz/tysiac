import type { GameContext } from "../pages/Models";
import MusicService from "./MusicService";

const AUCTION = 1;
const DISTRIBUTION = 2;
const PLAYING = 3;
const SHOW_TABLE = 5;

/** Only compare consecutive server updates on the same live connection. */
export function createCardSounds() {
    let previous: { connection: string | null; phase: number; largest: number; onTable: number } | undefined;
    return (connection: string | null, game: GameContext, counts: number[]) => {
        const phase = game.gamePhase;
        const onTable = game.cardsOnTable?.length ?? 0;
        const largest = Math.max(...counts);
        const before = previous;
        previous = { connection, phase, largest, onTable };
        if (!connection || before?.connection !== connection) return;

        if (before.phase === SHOW_TABLE && phase === AUCTION) MusicService.playShuffle();
        if (before.phase === PLAYING && onTable === before.onTable + 1) MusicService.playCardSlide();

        // The auction winner alone holds extra cards. The final transfer also starts play.
        if (before.phase === DISTRIBUTION && (phase === DISTRIBUTION || phase === PLAYING)
            && largest === before.largest - 1) MusicService.playCardSlide();
    };
}
