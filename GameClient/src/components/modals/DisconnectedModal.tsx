interface DisconnectedModalProps {
    open: boolean;
    disconnectedCount: number;
    onLeave: () => void;
}

const DisconnectedModal = (props: DisconnectedModalProps) => {
    
    return <>{!props.open ? null : (
        <div class="dialog-backdrop z-[150] animate-fade-in">
            <div class="panel panel-framed px-8 py-8 max-w-sm w-full flex flex-col items-center text-center">
                <div class="eyebrow text-wine mb-1">Połączenie przerwane</div>
                <h2 class="title text-2xl text-ink mb-3">Gra wstrzymana</h2>
                <p class="text-ink-soft mb-6">
                    {props.disconnectedCount} gracz(y) stracił(y) połączenie.<br />
                    Zaczekaj na ich powrót lub opuść stół.
                </p>
                <button class="btn btn-danger w-full" onClick={props.onLeave}>
                    Wyjdź ze stołu
                </button>
            </div>
        </div>
    )}</>;
};

export default DisconnectedModal;
