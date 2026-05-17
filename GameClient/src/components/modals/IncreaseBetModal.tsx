import { FaArrowUp, FaArrowDown, FaCheck, FaHandPaper } from "react-icons/fa";

interface IncreaseBetModalProps {
    open: boolean;
    currentBet: number;
    onRaise: () => void;
    onLower: () => void;
    onPass: () => void;
    onAccept: () => void;
    disabled?: boolean;
    minBet: number;
    maxBet: number;
}

const IncreaseBetModal: React.FC<IncreaseBetModalProps> = (
    { open, currentBet, onRaise, onLower, onPass, onAccept, disabled = false, minBet, maxBet }
) => {
    if (!open) return null;
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
            <div className="glass-modal p-8 min-w-[360px] flex flex-col items-center animate-fade-in">
                <h2 className="text-3xl font-bold mb-6 text-transparent bg-clip-text bg-gradient-to-r from-emerald-300 to-cyan-300 drop-shadow text-center">Wygrałeś licytację!</h2>

                <div className="grid grid-cols-2 gap-4 mb-6 w-full">
                    <div className="backdrop-blur-md bg-emerald-500/20 border border-emerald-400/30 rounded-xl p-4 text-center">
                        <p className="text-emerald-200 text-xs font-semibold mb-1">Obecny zakład:</p>
                        <p className="text-emerald-100 font-extrabold text-2xl">{minBet - 10}</p>
                    </div>
                    <div className="backdrop-blur-md bg-amber-500/20 border border-amber-400/30 rounded-xl p-4 text-center">
                        <p className="text-amber-200 text-xs font-semibold mb-1">Podbij do:</p>
                        <p className="text-amber-100 font-extrabold text-2xl">{currentBet}</p>
                    </div>
                </div>

                <div className="flex gap-3 mb-4 w-full">
                    <button
                        className={`btn-glass-primary flex-1 flex items-center justify-center gap-2 ${disabled || currentBet >= maxBet ? 'opacity-50 cursor-not-allowed' : ''
                            }`}
                        onClick={onRaise}
                        disabled={disabled || currentBet >= maxBet}
                        title="Podbij zakład"
                    >
                        <FaArrowUp /> +10
                    </button>
                    <button
                        className={`btn-glass-primary flex-1 flex items-center justify-center gap-2 ${disabled || currentBet <= minBet ? 'opacity-50 cursor-not-allowed' : ''
                            }`}
                        onClick={onLower}
                        disabled={disabled || currentBet <= minBet}
                        title="Obniż zakład"
                    >
                        <FaArrowDown /> -10
                    </button>
                </div>

                <div className="flex gap-3 w-full">
                    <button
                        className={`btn-glass-secondary flex-1 flex items-center justify-center gap-2 ${disabled ? 'opacity-50 cursor-not-allowed' : ''
                            }`}
                        onClick={onPass}
                        disabled={disabled}
                        title="Zostań"
                    >
                        <FaHandPaper /> Zostań
                    </button>
                    <button
                        className={`btn-glass-success flex-1 flex items-center justify-center gap-2 ${disabled ? 'opacity-50 cursor-not-allowed' : ''
                            }`}
                        onClick={onAccept}
                        disabled={disabled}
                        title="Podbij"
                    >
                        <FaCheck /> Podbij
                    </button>
                </div>
            </div>
        </div>
    );
}
export default IncreaseBetModal;