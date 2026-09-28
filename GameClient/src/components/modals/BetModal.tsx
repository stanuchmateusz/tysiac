import { FaMinus, FaPlus } from "react-icons/fa";
import FloatingWindow from "../FloatingWindow";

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
    onClose,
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
        <FloatingWindow title="Licytacja — Twoja kolej" onClose={onClose} anchor="bottom-center" storageKey="bet" width={340}>
            <div className="flex flex-col items-center">
                <div className="flex items-center justify-center gap-4 w-full">
                    <button
                        className="btn btn-secondary btn-icon w-11 h-11 rounded-full"
                        onClick={onLower}
                        disabled={disabled || currentBet <= minBet}
                        title="Obniż o 10"
                        aria-label="Obniż o 10"
                    >
                        <FaMinus />
                    </button>
                    <div className="text-center min-w-[6rem]">
                        <div className="eyebrow">Twoja stawka</div>
                        <div className="title text-5xl text-ink tabular-nums">{currentBet}</div>
                    </div>
                    <button
                        className="btn btn-secondary btn-icon w-11 h-11 rounded-full"
                        onClick={onRaise}
                        disabled={disabled || currentBet >= maxBet}
                        title="Podbij o 10"
                        aria-label="Podbij o 10"
                    >
                        <FaPlus />
                    </button>
                </div>
                <div className="text-xs text-ink-muted mt-1 tabular-nums">
                    od {minBet} do {maxBet}
                </div>
                <div className="grid grid-cols-2 gap-2 mt-4 w-full">
                    <button className="btn btn-secondary" onClick={onPass} disabled={disabled} title="Pasuj">
                        Pas
                    </button>
                    <button className="btn btn-primary" onClick={onAccept} disabled={disabled} title="Licytuj">
                        Licytuj {currentBet}
                    </button>
                </div>
            </div>
        </FloatingWindow>
    );
}
