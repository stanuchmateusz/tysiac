import ScoreTable from "../ScoreTable";
import type { GameMode } from "../../pages/Models";

interface ScoreModalProps {
    open: boolean;
    gameUserCtx: any;
    gameMode?: GameMode;
    onClose: () => void;
}

const ScoreModal: React.FC<ScoreModalProps> = ({ open, gameUserCtx, gameMode, onClose }) => {
    if (!open) return null;
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm animate-fade-in">
            <div className="bg-gradient-to-br from-slate-900/80 via-slate-800/80 to-slate-900/80 rounded-3xl p-8 shadow-2xl flex flex-col items-center border border-slate-600/50 min-w-[360px] max-w-[90%] backdrop-blur-md">
                <h2 className="text-3xl font-bold mb-6 text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 to-blue-300 drop-shadow">
                    Wyniki Rund
                </h2>
                <ScoreTable gameUserCtx={gameUserCtx} gameMode={gameMode} />
                <button
                    className="mt-8 px-8 py-3 bg-gradient-to-r from-slate-700/60 to-slate-600/60 hover:from-slate-600/60 hover:to-slate-500/60 rounded-xl text-white font-semibold shadow-lg text-lg transition-all duration-150 cursor-pointer border border-slate-500/30 backdrop-blur-sm"
                    onClick={onClose}
                >
                    Zamknij
                </button>
            </div>
        </div>
    );
};

export default ScoreModal;