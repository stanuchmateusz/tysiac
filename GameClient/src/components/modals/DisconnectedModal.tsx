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
        <div className="dialog-backdrop z-[150] animate-fade-in">
            <div className="panel panel-framed px-8 py-8 max-w-sm w-full flex flex-col items-center text-center">
                <div className="eyebrow text-wine mb-1">Połączenie przerwane</div>
                <h2 className="title text-2xl text-ink mb-3">Gra wstrzymana</h2>
                <p className="text-ink-soft mb-6">
                    {disconnectedCount} gracz(y) stracił(y) połączenie.<br />
                    Zaczekaj na ich powrót lub opuść stół.
                </p>
                <button className="btn btn-danger w-full" onClick={onLeave}>
                    Wyjdź ze stołu
                </button>
            </div>
        </div>
    );
};

export default DisconnectedModal;
