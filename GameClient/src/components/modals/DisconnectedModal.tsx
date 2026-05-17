interface DisconnectedModalProps {
    open: boolean;
    disconnectedCount: number;
    onLeave: () => void;
}

const DisconnectedModal: React.FC<DisconnectedModalProps> = ({
    open,
    disconnectedCount,
    onLeave
}) => {
    if (!open) return null;
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm animate-fade-in">
            <div className="glass-modal p-8 min-w-[340px] flex flex-col items-center">
                <h2 className="text-3xl font-bold mb-4 text-red-300 drop-shadow">Gra została spauzowana</h2>
                <div className="mb-6 text-base text-slate-200 text-center bg-red-500/10 border border-red-500/30 rounded-lg p-4 mb-6">
                    <p className="font-semibold text-red-300 mb-2">⚠ Połączenie przerwane</p>
                    {disconnectedCount} gracz(y) stracił(y) połączenie.<br />
                    Zaczekaj na ich powrót lub opuść stół.
                </div>
                <button
                    className="btn-glass-danger w-full"
                    onClick={onLeave}
                >
                    Wyjdź ze stołu
                </button>
            </div>
        </div>
    );
};

export default DisconnectedModal;