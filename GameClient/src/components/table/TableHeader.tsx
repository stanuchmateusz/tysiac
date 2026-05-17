import { ImExit } from "react-icons/im";
import Timer from "./Timer";
import { FaCoins, FaStar } from "react-icons/fa";
import type { GameContext, GameUserContext } from "../../pages/Models";
import { SUIT_ICONS } from "../../utils/CardUtils";
import ScoreDisplay from "../ScoreDisplay";

type TableHeaderProps = {
    gameCtx?: GameContext | null;
    gameUserCtx?: GameUserContext | null;
    handleLeaveRoom: () => void;
};

const TableHeader: React.FC<TableHeaderProps> = ({ gameCtx, gameUserCtx, handleLeaveRoom }) => {
    return (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-3 py-3 border-b border-gray-700 bg-gradient-to-r from-blue-900/80 to-gray-900/80 backdrop-blur-sm">
            <div className="flex gap-3 items-center flex-wrap w-full sm:w-auto">
                <div className="backdrop-blur-md bg-yellow-900/30 border border-yellow-400/40 rounded-2xl px-3 py-2 shadow-lg hover:bg-yellow-900/40 transition-all">
                    <div className="flex items-center gap-1">
                        <FaCoins className="text-yellow-400 text-sm" />
                        <span className="text-yellow-200 text-xs font-semibold">Zakład:</span>
                        <span className="text-yellow-300 font-bold text-sm">{gameCtx?.currentBet ?? '-'}</span>
                    </div>
                </div>

                <div
                    className="backdrop-blur-md bg-green-900/30 border border-green-400/40 rounded-2xl px-3 py-2 shadow-lg hover:bg-green-900/40 transition-all"
                    title={gameCtx?.trumpSuit ? `Meldunek: ${gameCtx.trumpSuit}` : "Brak meldunku"}
                >
                    <div className="flex items-center gap-1">
                        <FaStar className="text-green-400 text-sm" />
                        <span className="text-green-200 text-xs font-semibold">Meldunek:</span>
                        <span className="text-green-300 font-bold text-sm">{gameCtx?.trumpSuit ? SUIT_ICONS[gameCtx.trumpSuit] : '-'}</span>
                    </div>
                </div>

                <ScoreDisplay gameCtx={gameCtx} gameUserCtx={gameUserCtx} />
            </div>

            <div className="flex justify-center sm:justify-end items-center gap-2 w-full sm:w-auto">
                <Timer />
                <button
                    onClick={handleLeaveRoom}
                    className="px-3 py-2 bg-gradient-to-r from-red-500 to-red-700 hover:from-red-600 hover:to-red-800 text-white rounded-xl font-semibold shadow flex items-center gap-2 transition-all duration-150 cursor-pointer text-sm sm:text-base"
                    aria-label="Wyjdź"
                >
                    Wyjdź <ImExit />
                </button>
            </div>
        </div>
    );
};

export default TableHeader;
