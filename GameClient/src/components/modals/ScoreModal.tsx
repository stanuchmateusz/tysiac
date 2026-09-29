import ScoreTable from "../ScoreTable";
import FloatingWindow from "../FloatingWindow";

interface ScoreModalProps {
    open: boolean;
    gameUserCtx: any;
    gameMode?: number;
    onClose: () => void;
}

const ScoreModal: React.FC<ScoreModalProps> = ({ open, gameUserCtx, gameMode, onClose }) => {
    if (!open) return null;
    return (
        <FloatingWindow title="Wyniki rund" onClose={onClose} anchor="left-center" storageKey="scores" width={480}>
            <ScoreTable gameUserCtx={gameUserCtx} gameMode={gameMode} />
        </FloatingWindow>
    );
};

export default ScoreModal;
