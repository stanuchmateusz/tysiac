import type { GameContext, GameUserContext } from "../pages/Models";

type ScoreDisplayProps = {
    gameCtx?: GameContext | null;
    gameUserCtx?: GameUserContext | null;
};

interface PlayerScore {
    playerName: string;
    score: number;
    isMe: boolean;
}

const ScoreChip = ({ label, score, accent, highlight }: { label: string; score: number; accent: string; highlight?: boolean }) => (
    <div className={`flex items-center gap-2 pl-2 pr-2.5 py-1 rounded bg-black/25 border-l-4 ${accent} ${highlight ? "ring-1 ring-brass/60" : ""}`}>
        <span className="text-xs font-semibold text-paper/70 truncate max-w-[7rem]">{label}</span>
        <span className="font-semibold text-paper tabular-nums text-lg leading-none">{score}</span>
    </div>
);

const ScoreDisplay: React.FC<ScoreDisplayProps> = ({ gameCtx, gameUserCtx }) => {
    if (!gameUserCtx) return null;

    const isSiadanyMode = gameCtx?.gameMode === 0; // GameMode.Siadany

    if (isSiadanyMode) {
        // Siadany Mode: Show team scores
        return (
            <div className="flex gap-2 items-center">
                <ScoreChip label="Nasza drużyna" score={gameUserCtx?.myTeamScore[0] ?? 0} accent="border-navy-light" highlight />
                <ScoreChip label="Przeciwnicy" score={gameUserCtx?.opponentScore[0] ?? 0} accent="border-wine-light" />
            </div>
        );
    }

    // Standard Mode: Show individual player scores
    const playerScores: PlayerScore[] = [
        {
            playerName: gameUserCtx.me.nickname,
            score: gameUserCtx.myTeamScore[0] ?? 0,
            isMe: true,
        },
    ];

    // Add individual opponent player scores
    if (gameUserCtx.otherPlayers && gameUserCtx.otherPlayersScores) {
        gameUserCtx.otherPlayers.forEach((player, idx) => {
            const playerScore = gameUserCtx.otherPlayersScores?.[idx]?.[0] ?? 0;
            playerScores.push({
                playerName: player.nickname,
                score: playerScore,
                isMe: false,
            });
        });
    }

    const accents = ["border-navy-light", "border-wine-light", "border-brass"];

    return (
        <div className="flex gap-2 flex-wrap items-center">
            {playerScores.map((player, idx) => (
                <ScoreChip
                    key={idx}
                    label={player.playerName}
                    score={player.score}
                    accent={accents[idx % accents.length]}
                    highlight={player.isMe}
                />
            ))}
        </div>
    );
};

export default ScoreDisplay;
