import { FaMinus, FaPlus } from "react-icons/fa";
import FloatingWindow from "../FloatingWindow";
import Kbd from "../Kbd";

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
    hintsVisible?: boolean;
}

const IncreaseBetModal: React.FC<IncreaseBetModalProps> = (
    { open, currentBet, onRaise, onLower, onPass, onAccept, disabled = false, minBet, maxBet, hintsVisible = false }
) => {
    if (!open) return null;
    return (
        <FloatingWindow title="Wygrałeś licytację" anchor="bottom-center" storageKey="bet" width={360}>
            <div className="flex flex-col items-center">
                <p className="text-sm text-ink-soft mb-3 text-center">Możesz zostać przy obecnym zakładzie albo go podbić.</p>
                <div className="grid grid-cols-2 w-full panel-section divide-x divide-paper-edge mb-3">
                    <div className="text-center py-2">
                        <div className="eyebrow">Obecny zakład</div>
                        <div className="title text-2xl text-ink-soft tabular-nums">{minBet - 10}</div>
                    </div>
                    <div className="text-center py-2">
                        <div className="eyebrow">Podbij do</div>
                        <div className="title text-2xl text-ink tabular-nums">{currentBet}</div>
                    </div>
                </div>

                <div className="flex gap-2 w-full">
                    <button
                        className="btn btn-secondary flex-1"
                        onClick={onLower}
                        disabled={disabled || currentBet <= minBet}
                        title="Obniż o 10"
                    >
                        <FaMinus /> 10
                        {hintsVisible && <Kbd>←</Kbd>}
                    </button>
                    <button
                        className="btn btn-secondary flex-1"
                        onClick={onRaise}
                        disabled={disabled || currentBet >= maxBet}
                        title="Podbij o 10"
                    >
                        <FaPlus /> 10
                        {hintsVisible && <Kbd>→</Kbd>}
                    </button>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-2 w-full">
                    <button className="btn btn-secondary" onClick={onPass} disabled={disabled} title="Zostań">
                        Zostań
                        {hintsVisible && <Kbd>Esc</Kbd>}
                    </button>
                    <button className="btn btn-primary" onClick={onAccept} disabled={disabled} title="Podbij">
                        Podbij
                        {hintsVisible && <Kbd>Enter</Kbd>}
                    </button>
                </div>
            </div>
        </FloatingWindow>
    );
}
export default IncreaseBetModal;
