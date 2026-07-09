import ScoreTable from "../ScoreTable";

interface EndGameModalProps {
    open: boolean;
    gameUserCtx: any;
    gameMode?: number;
    onLeave: () => void;
}

const STANDARD_PLAYER_STYLES = [
    { label: "text-cyan-200", value: "text-cyan-100", bg: "bg-cyan-500/20", border: "border-cyan-400/30" },
    { label: "text-orange-200", value: "text-orange-100", bg: "bg-orange-500/20", border: "border-orange-400/30" },
    { label: "text-violet-200", value: "text-violet-100", bg: "bg-violet-500/20", border: "border-violet-400/30" },
];

const EndGameModal: React.FC<EndGameModalProps> = ({ open, gameUserCtx, gameMode, onLeave }) => {
    if (!open) return null;

    const isSiadanyMode = gameMode === 0;
    const myScore = gameUserCtx?.myTeamScore[0] ?? 0;
    const oppScore = gameUserCtx?.opponentScore[0] ?? 0;

    const standardPlayers = !isSiadanyMode
        ? [
              { nickname: gameUserCtx?.me?.nickname || "Ja", score: myScore, isMe: true },
              ...(gameUserCtx?.otherPlayers || []).map((player: { nickname: string }, idx: number) => ({
                  nickname: player.nickname,
                  score: gameUserCtx?.otherPlayersScores?.[idx]?.[0] ?? 0,
                  isMe: false,
              })),
          ]
        : [];

    const maxStandardScore = standardPlayers.length > 0 ? Math.max(...standardPlayers.map((p) => p.score)) : 0;
    const winnersCount = standardPlayers.filter((p) => p.score === maxStandardScore).length;
    const iAmWinner = !isSiadanyMode && standardPlayers.some((p) => p.isMe && p.score === maxStandardScore);

    let resultMessage = "";
    let resultColor = "";

    if (isSiadanyMode) {
        if (myScore > oppScore) {
            resultMessage = "Gratulacje, drużyna wygrała!";
            resultColor = "text-emerald-300";
        } else if (myScore < oppScore) {
            resultMessage = "Niestety, drużyna przegrała.";
            resultColor = "text-red-300";
        } else {
            resultMessage = "Remis!";
            resultColor = "text-amber-300";
        }
    } else if (winnersCount > 1) {
        resultMessage = "Remis!";
        resultColor = "text-amber-300";
    } else if (iAmWinner) {
        resultMessage = "Gratulacje, wygrałeś!";
        resultColor = "text-emerald-300";
    } else {
        resultMessage = "Niestety, tym razem się nie udało.";
        resultColor = "text-red-300";
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm animate-fade-in">
            <div className="bg-gradient-to-br from-slate-900/90 via-slate-800/90 to-slate-900/90 rounded-3xl p-8 shadow-2xl flex flex-col items-center border border-slate-600/50 min-w-[340px] backdrop-blur-md">
                <h2 className="text-4xl font-bold mb-2 text-transparent bg-clip-text bg-gradient-to-r from-emerald-300 to-cyan-300 drop-shadow">
                    Koniec Gry!
                </h2>

                <div className="mb-6 text-center w-full">
                    <p className="text-slate-300 text-sm mb-3 font-semibold">Ostateczny wynik:</p>
                    {isSiadanyMode ? (
                        <div className="flex justify-center gap-4 mb-4">
                            <div className="backdrop-blur-md bg-cyan-500/20 border border-cyan-400/30 rounded-2xl px-4 py-3">
                                <p className="text-cyan-200 text-xs font-semibold mb-1">Twoja drużyna</p>
                                <p className="text-cyan-100 font-bold text-2xl">{myScore}</p>
                            </div>
                            <div className="backdrop-blur-md bg-orange-500/20 border border-orange-400/30 rounded-2xl px-4 py-3">
                                <p className="text-orange-200 text-xs font-semibold mb-1">Przeciwnicy</p>
                                <p className="text-orange-100 font-bold text-2xl">{oppScore}</p>
                            </div>
                        </div>
                    ) : (
                        <div className="flex justify-center gap-3 flex-wrap mb-4">
                            {standardPlayers.map((player, idx) => {
                                const style = STANDARD_PLAYER_STYLES[idx % STANDARD_PLAYER_STYLES.length];
                                const isWinner = player.score === maxStandardScore;
                                return (
                                    <div
                                        key={player.nickname}
                                        className={`backdrop-blur-md ${style.bg} border ${style.border} rounded-2xl px-4 py-3 ${player.isMe ? "ring-2 ring-cyan-400/50" : ""} ${isWinner ? "ring-2 ring-emerald-400/60" : ""}`}
                                    >
                                        <p className={`${style.label} text-xs font-semibold mb-1 truncate max-w-[100px]`}>
                                            {player.nickname}
                                        </p>
                                        <p className={`${style.value} font-bold text-2xl`}>{player.score}</p>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    <p className={`font-bold text-lg ${resultColor} drop-shadow`}>{resultMessage}</p>
                </div>

                <div className="w-full mb-6">
                    <ScoreTable gameUserCtx={gameUserCtx} gameMode={gameMode} />
                </div>

                <button
                    className="px-8 py-3 bg-gradient-to-r from-red-600/70 to-red-700/70 hover:from-red-700/80 hover:to-red-800/80 rounded-xl text-white font-semibold shadow-lg text-lg transition-all duration-150 cursor-pointer border border-red-500/30 backdrop-blur-sm"
                    onClick={onLeave}
                >
                    Wyjdź z gry
                </button>
            </div>
        </div>
    );
};

export default EndGameModal;
