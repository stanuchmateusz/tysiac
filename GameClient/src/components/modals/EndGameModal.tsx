import ScoreTable from "../ScoreTable";
import type { GameMode } from "../../pages/Models";

interface EndGameModalProps {
    open: boolean;
    gameUserCtx: any;
    gameMode?: GameMode;
    onLeave: () => void;
}

const EndGameModal: React.FC<EndGameModalProps> = ({ open, gameUserCtx, gameMode, onLeave }) => {
    if (!open) return null;

    const isSiadanyMode = gameMode === 0;
    const myScore = gameUserCtx?.myTeamScore[0] ?? 0;
    const oppScore = gameUserCtx?.opponentScore[0] ?? 0;

    let resultMessage = "";
    let resultColor = "";

    if (myScore > oppScore) {
        resultMessage = isSiadanyMode ? "Gratulacje, drużyna wygrała!" : "Gratulacje, wygrałeś!";
        resultColor = "text-emerald-300";
    } else if (myScore < oppScore) {
        resultMessage = isSiadanyMode ? "Niestety, drużyna przegrała." : "Niestety, tym razem się nie udało.";
        resultColor = "text-red-300";
    } else {
        resultMessage = "Remis!";
        resultColor = "text-amber-300";
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm animate-fade-in">
            <div className="bg-gradient-to-br from-slate-900/90 via-slate-800/90 to-slate-900/90 rounded-3xl p-8 shadow-2xl flex flex-col items-center border border-slate-600/50 min-w-[340px] backdrop-blur-md">
                <h2 className="text-4xl font-bold mb-2 text-transparent bg-clip-text bg-gradient-to-r from-emerald-300 to-cyan-300 drop-shadow">
                    Koniec Gry!
                </h2>

                <div className="mb-6 text-center w-full">
                    <p className="text-slate-300 text-sm mb-3 font-semibold">Ostateczny wynik:</p>
                    <div className="flex justify-center gap-4 mb-4">
                        <div className="backdrop-blur-md bg-cyan-500/20 border border-cyan-400/30 rounded-2xl px-4 py-3">
                            <p className="text-cyan-200 text-xs font-semibold mb-1">
                                {isSiadanyMode ? "Twoja drużyna" : gameUserCtx?.me?.nickname}
                            </p>
                            <p className="text-cyan-100 font-bold text-2xl">{myScore}</p>
                        </div>
                        <div className="backdrop-blur-md bg-orange-500/20 border border-orange-400/30 rounded-2xl px-4 py-3">
                            <p className="text-orange-200 text-xs font-semibold mb-1">
                                {isSiadanyMode ? "Przeciwnicy" : "Pozostali"}
                            </p>
                            <p className="text-orange-100 font-bold text-2xl">{oppScore}</p>
                        </div>
                    </div>
                    <p className={`font-bold text-lg ${resultColor} drop-shadow`}>{resultMessage}</p>
                </div>

                <div className="w-full mb-6">
                    <ScoreTable gameUserCtx={gameUserCtx} gameMode={gameMode} />
                </div>

                <button
                    className="px-8 py-3 bg-gradient-to-r from-red-600/70 to-red-700/70 hover:from-red-700/80 hover:to-red-800/80 rounded-xl text-white font-semibold shadow-lg text-lg transition-all duration-150 cursor-pointer border border-red-500/30 backdrop-blur-sm"
                    onClick={onLeave}
                >
                    Wyjdź z gry
                </button>
            </div>
        </div>
    );
};

export default EndGameModal;