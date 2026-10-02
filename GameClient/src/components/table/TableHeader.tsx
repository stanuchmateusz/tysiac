import { ImExit } from "react-icons/im";
import { FaChartLine } from "react-icons/fa";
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

const TableHeader: React.FC<TableHeaderProps> = ({ gameCtx, gameUserCtx, isMyTurn, showScores, handleLeaveRoom, onCopyWatch }) => {
    const trump = gameCtx?.trumpSuit;
    const me = gameUserCtx?.me;
    return (
        <header className="hud flex flex-wrap items-center justify-between gap-2 px-2.5 py-2">
            <div className="flex gap-2 items-center flex-wrap">
                <div className="flex items-baseline gap-1.5 px-2.5 py-1 rounded bg-black/25">
                    <span className="eyebrow text-paper/60">Zakład</span>
                    <span className="font-semibold text-brass-light tabular-nums text-lg leading-none">{gameCtx?.currentBet ?? '–'}</span>
                </div>

                <div
                    className="flex items-baseline gap-1.5 px-2.5 py-1 rounded bg-black/25"
                    title={trump ? `Meldunek: ${SUIT_ICONS[trump]}` : "Brak meldunku"}
                >
                    <span className="eyebrow text-paper/60">Meldunek</span>
                    <span className={`font-semibold text-lg leading-none ${trump && RED_SUITS.includes(trump) ? "text-wine-light" : "text-paper"}`}>
                        {trump ? SUIT_ICONS[trump] : '–'}
                    </span>
                </div>

                <ScoreDisplay gameCtx={gameCtx} gameUserCtx={gameUserCtx} />
            </div>

            <div className="flex items-center gap-2 flex-wrap justify-end">
                {me && (
                    <div className={`flex items-center gap-2 pl-1 pr-2.5 py-0.5 rounded-full border ${isMyTurn ? "border-brass bg-brass/15" : "border-transparent"}`}>
                        <Avatar avatar={me.avatar} seed={me.id || me.nickname} size="sm" />
                        <span className="text-sm font-semibold max-w-[8rem] truncate">{me.nickname}</span>
                        {isMyTurn && <span className="text-xs font-semibold text-brass-light">Twój ruch</span>}
                    </div>
                )}
                <Timer />
                {gameCtx?.isPublic && onCopyWatch && (
                    <button onClick={onCopyWatch} className="btn btn-ghost btn-sm" aria-label="Kopiuj link do oglądania">
                        Oglądaj
                    </button>
                )}
                <button onClick={showScores} className="btn btn-ghost btn-sm" aria-label="Wyniki">
                    <FaChartLine /> Wyniki
                </button>
                <button onClick={handleLeaveRoom} className="btn btn-danger btn-sm" aria-label="Wyjdź">
                    <ImExit /> Wyjdź
                </button>
            </div>
        </header>
    );
};

export default TableHeader;
