import { SUIT_ICONS } from "../../utils/CardUtils";

interface TrumpModalProps {
    open: boolean;
    trumpSuit?: number | null;
}

const RED_SUITS = [3, 4];

const TrumpModal = (props: TrumpModalProps) => {
    
    return <>{!props.open ? null : (
        <div class="fixed inset-0 z-50 flex items-center justify-center pointer-events-none animate-fade-in-fast">
            <div class="panel panel-framed px-10 py-6 flex flex-col items-center animate-trump-pop">
                <span class="eyebrow mb-1">Nowy meldunek</span>
                <span class={`text-7xl leading-none animate-trump-shine ${props.trumpSuit && RED_SUITS.includes(props.trumpSuit) ? "text-wine" : "text-ink"}`}>
                    {props.trumpSuit ? SUIT_ICONS[props.trumpSuit] : '–'}
                </span>
            </div>
        </div>
    )}</>;
};

export default TrumpModal;
