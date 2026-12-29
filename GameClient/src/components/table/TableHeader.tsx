import { ImExit } from "../icons";
import { FaChartLine } from "../icons";
import Timer from "./Timer";
import type { GameContext, GameUserContext } from "../../pages/Models";
import { SUIT_ICONS } from "../../utils/CardUtils";
import ScoreDisplay from "../ScoreDisplay";
import Avatar from "../Avatar";

type TableHeaderProps = {
    gameCtx?: GameContext | null;
    gameUserCtx?: GameUserContext | null;
    isMyTurn?: boolean;
    showScores: () => void;
    handleLeaveRoom: () => void;
    onCopyWatch?: () => void;
};

const RED_SUITS = [3, 4];

const TableHeader = (props: TableHeaderProps) => {
    const trump = () => props.gameCtx?.trumpSuit;
    const me = () => props.gameUserCtx?.me;
    return (
        <header class="hud flex flex-wrap items-center justify-between gap-2 px-2.5 py-2">
            <div class="flex gap-2 items-center flex-wrap">
                <div class="flex items-baseline gap-1.5 px-2.5 py-1 rounded bg-black/25">
                    <span class="eyebrow text-paper/60">Zakład</span>
                    <span class="font-semibold text-brass-light tabular-nums text-lg leading-none">{props.gameCtx?.currentBet ?? '–'}</span>
                </div>

                <div
                    class="flex items-baseline gap-1.5 px-2.5 py-1 rounded bg-black/25"
                    title={trump() ? `Meldunek: ${SUIT_ICONS[trump()!]}` : "Brak meldunku"}
                >
                    <span class="eyebrow text-paper/60">Meldunek</span>
                    <span class={`font-semibold text-lg leading-none ${trump() && RED_SUITS.includes(trump()!) ? "text-wine-light" : "text-paper"}`}>
                        {trump() ? SUIT_ICONS[trump()!] : '–'}
                    </span>
                </div>

                <ScoreDisplay gameCtx={props.gameCtx} gameUserCtx={props.gameUserCtx} />
            </div>

            <div class="flex items-center gap-2 flex-wrap justify-end">
                {me() && (
                    <div class={`flex items-center gap-2 pl-1 pr-2.5 py-0.5 rounded-full border ${props.isMyTurn ? "border-brass bg-brass/15" : "border-transparent"}`}>
                        <Avatar avatar={me()!.avatar} seed={me()!.id || me()!.nickname} size="sm" />
                        <span class="text-sm font-semibold max-w-[8rem] truncate">{me()!.nickname}</span>
                        {props.isMyTurn && <span class="text-xs font-semibold text-brass-light">Twój ruch</span>}
                    </div>
                )}
                <Timer />
                {props.gameCtx?.isPublic && props.onCopyWatch && (
                    <button onClick={props.onCopyWatch} class="btn btn-ghost btn-sm" aria-label="Kopiuj link do oglądania">
                        Oglądaj
                    </button>
                )}
                <button onClick={props.showScores} class="btn btn-ghost btn-sm" aria-label="Wyniki">
                    <FaChartLine /> Wyniki
                </button>
                <button onClick={props.handleLeaveRoom} class="btn btn-danger btn-sm" aria-label="Wyjdź">
                    <ImExit /> Wyjdź
                </button>
            </div>
        </header>
    );
};

export default TableHeader;
