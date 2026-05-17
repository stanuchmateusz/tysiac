import { FaArrowUp, FaArrowDown, FaCheck, FaTimes, FaHandPaper } from "react-icons/fa";

export default function BetModal({
    open,
    currentBet,
    onRaise,
    onLower,
    onPass,
    onAccept,
    disabled,
    minBet,
    maxBet,
    onClose, // optional: add if you want a close button
}: {
    open: boolean,
    currentBet: number,
    onRaise: () => void,
    onLower: () => void,
    onPass: () => void,
    onAccept: () => void,
    disabled?: boolean,
    minBet: number,
    maxBet: number,
    onClose?: () => void,
}) {
    if (!open) return null;
    return (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-sm">
            <div className="glass-modal p-8 min-w-[360px] flex flex-col items-center animate-fade-in relative">
                {onClose && (
                    <button
                        className="absolute top-4 right-4 text-slate-400 hover:text-cyan-400 text-xl transition-colors"
                        onClick={onClose}
                        aria-label="Zamknij"
                    >
                        <FaTimes />
                    </button>
                )}
                <h2 className="text-3xl font-bold mb-6 text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 to-blue-300 drop-shadow">Licytacja</h2>
                <div className="mb-6 text-lg text-cyan-200 flex flex-col items-center">
                    <span>Wybrany zakład:</span>
                    <span className="font-extrabold text-amber-300 text-4xl drop-shadow-lg mt-2">{currentBet}</span>
                </div>
                <div className="flex gap-3 mb-4">
                    <button
                        className={`btn-glass-primary flex items-center gap-2 ${disabled || currentBet >= maxBet
                                ? 'opacity-50 cursor-not-allowed'
                                : ''
                            }`}
                        onClick={onRaise}
                        disabled={disabled || currentBet >= maxBet}
                        title="Podbij zakład"
                    >
                        <FaArrowUp /> +10
                    </button>
                    <button
                        className={`btn-glass-primary flex items-center gap-2 ${disabled || currentBet <= minBet
                                ? 'opacity-50 cursor-not-allowed'
                                : ''
                            }`}
                        onClick={onLower}
                        disabled={disabled || currentBet <= minBet}
                        title="Obniż zakład"
                    >
                        <FaArrowDown /> -10
                    </button>
                </div>
                <div className="flex gap-3 mt-4 w-full">
                    <button
                        className={`btn-glass-danger flex-1 flex items-center justify-center gap-2 ${disabled ? 'opacity-50 cursor-not-allowed' : ''
                            }`}
                        onClick={onPass}
                        disabled={disabled}
                        title="Pasuj"
                    >
                        <FaHandPaper /> Pass
                    </button>
                    <button
                        className={`btn-glass-success flex-1 flex items-center justify-center gap-2 ${disabled ? 'opacity-50 cursor-not-allowed' : ''
                            }`}
                        onClick={onAccept}
                        disabled={disabled}
                        title="Akceptuj zakład"
                    >
                        <FaCheck /> Akceptuj
                    </button>
                </div>
                <div className="mt-6 text-xs text-slate-400 text-center">
                    Minimalny zakład: <span className="font-bold text-slate-300">{minBet}</span> | Maksymalny: <span className="font-bold text-slate-300">{maxBet}</span>
                </div>
            </div>
        </div>
    );
}