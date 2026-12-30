import type { GameUserContext } from "../../pages/Models";
import ScoreTable from "../ScoreTable";
import FloatingWindow from "../FloatingWindow";

interface ScoreModalProps {
    open: boolean;
    gameUserCtx: GameUserContext | null;
    gameMode?: number;
    onClose: () => void;
}

const ScoreModal = (props: ScoreModalProps) => {
    
    return <>{!props.open ? null : (
        <FloatingWindow title="Wyniki rund" onClose={props.onClose} anchor="left-center" storageKey="scores" width={480}>
            <ScoreTable gameUserCtx={props.gameUserCtx} gameMode={props.gameMode} />
        </FloatingWindow>
    )}</>;
};

export default ScoreModal;
