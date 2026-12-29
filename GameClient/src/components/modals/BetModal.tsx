import { FaMinus, FaPlus } from "../icons";
import FloatingWindow from "../FloatingWindow";
import Kbd from "../Kbd";

export default function BetModal(props: {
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
    hintsVisible?: boolean,
}) {
    
    return <>{!props.open ? null : (
        <FloatingWindow title="Licytacja — Twoja kolej" onClose={props.onClose} anchor="bottom-center" storageKey="bet" width={340}>
            <div class="flex flex-col items-center">
                <div class="flex items-center justify-center gap-4 w-full">
                    <button
                        class="btn btn-secondary btn-icon relative w-11 h-11 rounded-full"
                        onClick={props.onLower}
                        disabled={props.disabled || props.currentBet <= props.minBet}
                        title="Obniż o 10"
                        aria-label="Obniż o 10"
                    >
                        <FaMinus />
                        {(props.hintsVisible ?? false) && <Kbd class="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2">←</Kbd>}
                    </button>
                    <div class="text-center min-w-[6rem]">
                        <div class="eyebrow">Twoja stawka</div>
                        <div class="title text-5xl text-ink tabular-nums">{props.currentBet}</div>
                    </div>
                    <button
                        class="btn btn-secondary btn-icon relative w-11 h-11 rounded-full"
                        onClick={props.onRaise}
                        disabled={props.disabled || props.currentBet >= props.maxBet}
                        title="Podbij o 10"
                        aria-label="Podbij o 10"
                    >
                        <FaPlus />
                        {(props.hintsVisible ?? false) && <Kbd class="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2">→</Kbd>}
                    </button>
                </div>
                <div class="text-xs text-ink-muted mt-1 tabular-nums">
                    od {props.minBet} do {props.maxBet}
                </div>
                <div class="grid grid-cols-2 gap-2 mt-4 w-full">
                    <button class="btn btn-secondary" onClick={props.onPass} disabled={props.disabled} title="Pasuj">
                        Pas
                        {(props.hintsVisible ?? false) && <Kbd>Esc</Kbd>}
                    </button>
                    <button class="btn btn-primary" onClick={props.onAccept} disabled={props.disabled} title="Licytuj">
                        Licytuj {props.currentBet}
                        {(props.hintsVisible ?? false) && <Kbd>Enter</Kbd>}
                    </button>
                </div>
            </div>
        </FloatingWindow>
    )}</>;
}
