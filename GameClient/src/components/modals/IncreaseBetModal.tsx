import { FaMinus, FaPlus } from "../icons";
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

const IncreaseBetModal = (
    props: IncreaseBetModalProps
) => {
    
    return <>{!props.open ? null : (
        <FloatingWindow title="Wygrałeś licytację" anchor="bottom-center" storageKey="bet" width={360}>
            <div class="flex flex-col items-center">
                <p class="text-sm text-ink-soft mb-3 text-center">Możesz zostać przy obecnym zakładzie albo go podbić.</p>
                <div class="grid grid-cols-2 w-full panel-section divide-x divide-paper-edge mb-3">
                    <div class="text-center py-2">
                        <div class="eyebrow">Obecny zakład</div>
                        <div class="title text-2xl text-ink-soft tabular-nums">{props.minBet - 10}</div>
                    </div>
                    <div class="text-center py-2">
                        <div class="eyebrow">Podbij do</div>
                        <div class="title text-2xl text-ink tabular-nums">{props.currentBet}</div>
                    </div>
                </div>

                <div class="flex gap-2 w-full">
                    <button
                        class="btn btn-secondary flex-1"
                        onClick={props.onLower}
                        disabled={(props.disabled ?? false) || props.currentBet <= props.minBet}
                        title="Obniż o 10"
                    >
                        <FaMinus /> 10
                        {(props.hintsVisible ?? false) && <Kbd>←</Kbd>}
                    </button>
                    <button
                        class="btn btn-secondary flex-1"
                        onClick={props.onRaise}
                        disabled={(props.disabled ?? false) || props.currentBet >= props.maxBet}
                        title="Podbij o 10"
                    >
                        <FaPlus /> 10
                        {(props.hintsVisible ?? false) && <Kbd>→</Kbd>}
                    </button>
                </div>

                <div class="grid grid-cols-2 gap-2 mt-2 w-full">
                    <button class="btn btn-secondary" onClick={props.onPass} disabled={(props.disabled ?? false)} title="Zostań">
                        Zostań
                        {(props.hintsVisible ?? false) && <Kbd>Esc</Kbd>}
                    </button>
                    <button class="btn btn-primary" onClick={props.onAccept} disabled={(props.disabled ?? false)} title="Podbij">
                        Podbij
                        {(props.hintsVisible ?? false) && <Kbd>Enter</Kbd>}
                    </button>
                </div>
            </div>
        </FloatingWindow>
    )}</>;
}
export default IncreaseBetModal;
