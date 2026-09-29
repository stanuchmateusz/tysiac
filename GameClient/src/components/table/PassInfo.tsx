interface PassInfoProps {
    open: boolean;
}

const PassInfo: React.FC<PassInfoProps> = ({ open }) => {
    if (!open) return null;
    return (
        <div className="fixed left-1/2 top-3/4 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none animate-fade-in-fast">
            <div className="rounded border-2 border-paper/80 bg-wine/90 px-8 py-3 shadow-2xl">
                <span className="title text-4xl text-paper tracking-[0.2em]">PAS</span>
            </div>
        </div>
    );
};

export default PassInfo;
