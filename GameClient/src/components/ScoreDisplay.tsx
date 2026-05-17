import type { GameContext, GameUserContext, GameMode } from "../pages/Models";

type ScoreDisplayProps = {
    gameCtx?: GameContext | null;
    gameUserCtx?: GameUserContext | null;
};

interface PlayerScore {
    playerName: string;
    score: number;
    isMe: boolean;
    color: string;
}

const ScoreDisplay: React.FC<ScoreDisplayProps> = ({ gameCtx, gameUserCtx }) => {
    if (!gameUserCtx) return null;

    const isSiadanyMode = gameCtx?.gameMode === 0; // GameMode.Siadany

    if (isSiadanyMode) {
        // Siadany Mode: Show team scores
        return (
            <div className="flex gap-3 items-center">
                <div className="backdrop-blur-md bg-blue-500/20 border border-blue-400/30 rounded-2xl px-4 py-2 shadow-lg hover:bg-blue-500/30 transition-all">
                    <div className="flex items-center gap-2">
                        <span className="text-blue-200 text-sm font-semibold">Nasza drużyna:</span>
                        <span className="text-blue-100 font-bold text-lg">{gameUserCtx?.myTeamScore[0] ?? 0}</span>
                    </div>
                </div>
                <div className="backdrop-blur-md bg-pink-500/20 border border-pink-400/30 rounded-2xl px-4 py-2 shadow-lg hover:bg-pink-500/30 transition-all">
                    <div className="flex items-center gap-2">
                        <span className="text-pink-200 text-sm font-semibold">Przeciwnicy:</span>
                        <span className="text-pink-100 font-bold text-lg">{gameUserCtx?.opponentScore[0] ?? 0}</span>
                    </div>
                </div>
            </div>
        );
    }

    // Standard Mode: Show individual player scores
    const playerScores: PlayerScore[] = [
        {
            playerName: gameUserCtx.me.nickname,
            score: gameUserCtx.myTeamScore[0] ?? 0,
            isMe: true,
            color: "from-cyan-500/20 to-blue-500/20 border-cyan-400/30",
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
                color: "from-orange-500/20 to-red-500/20 border-orange-400/30",
            });
        });
    }

    return (
        <div className="flex gap-2 flex-wrap items-center">
            {playerScores.map((player, idx) => (
                <div
                    key={idx}
                    className={`backdrop-blur-md bg-gradient-to-r ${player.color} border rounded-2xl px-3 py-2 shadow-lg hover:backdrop-blur-lg transition-all ${player.isMe ? "ring-2 ring-cyan-400/50" : ""
                        }`}
                >
                    <div className="flex items-center gap-2">
                        <span className={`${player.isMe ? "text-cyan-200" : "text-orange-200"} text-xs font-semibold truncate max-w-[80px]`}>
                            {player.playerName}:
                        </span>
                        <span className={`${player.isMe ? "text-cyan-100" : "text-orange-100"} font-bold text-base`}>
                            {player.score}
                        </span>
                    </div>
                </div>
            ))}
        </div>
    );
};

export default ScoreDisplay;
