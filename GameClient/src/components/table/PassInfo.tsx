interface PassInfoProps {
    open: boolean;
}

const PassInfo = (props: PassInfoProps) => {
    
    return <>{!props.open ? null : (
        <div class="fixed left-1/2 top-3/4 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none animate-fade-in-fast">
            <div class="rounded border-2 border-paper/80 bg-wine/90 px-8 py-3 shadow-2xl">
                <span class="title text-4xl text-paper tracking-[0.2em]">PAS</span>
            </div>
        </div>
    )}</>;
};

export default PassInfo;
