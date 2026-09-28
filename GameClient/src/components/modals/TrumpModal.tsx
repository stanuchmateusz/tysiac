import { SUIT_ICONS } from "../../utils/CardUtils";

interface TrumpModalProps {
    open: boolean;
    trumpSuit?: number | null;
}

const RED_SUITS = [3, 4];

const TrumpModal: React.FC<TrumpModalProps> = ({ open, trumpSuit }) => {
    if (!open) return null;
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none animate-fade-in-fast">
            <div className="panel panel-framed px-10 py-6 flex flex-col items-center animate-trump-pop">
                <span className="eyebrow mb-1">Nowy meldunek</span>
                <span className={`text-7xl leading-none animate-trump-shine ${trumpSuit && RED_SUITS.includes(trumpSuit) ? "text-wine" : "text-ink"}`}>
                    {trumpSuit ? SUIT_ICONS[trumpSuit] : '–'}
                </span>
            </div>
        </div>
    );
};

export default TrumpModal;
