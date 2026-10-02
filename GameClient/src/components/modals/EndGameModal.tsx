import { useState } from "react";
import ScoreTable from "../ScoreTable";
import Avatar from "../Avatar";
import type { Player } from "../../pages/Models";

interface EndGameModalProps {
    open: boolean;
    gameUserCtx: any;
    gameMode?: number;
    gameId?: string;
    onLeave: () => void;
    onReplay?: () => void;
    onRematch?: () => void;
}

const EndGameModal: React.FC<EndGameModalProps> = ({ open, gameUserCtx, gameMode, gameId, onLeave, onReplay, onRematch }) => {
    const [copied, setCopied] = useState(false);
    if (!open) return null;

    const isSiadanyMode = gameMode === 0;
    const myScore = gameUserCtx?.myTeamScore[0] ?? 0;
    const oppScore = gameUserCtx?.opponentScore[0] ?? 0;

    const standardPlayers = !isSiadanyMode
        ? [
              {
                  nickname: gameUserCtx?.me?.nickname || "Ja",
                  score: myScore,
                  isMe: true,
                  avatar: gameUserCtx?.me?.avatar,
                  seed: gameUserCtx?.me?.id || gameUserCtx?.me?.nickname || "me",
              },
              ...(gameUserCtx?.otherPlayers || []).map((player: Player, idx: number) => ({
                  nickname: player.nickname,
                  score: gameUserCtx?.otherPlayersScores?.[idx]?.[0] ?? 0,
                  isMe: false,
                  avatar: player.avatar,
                  seed: player.id || player.nickname,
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
            resultColor = "text-felt-600";
        } else if (myScore < oppScore) {
            resultMessage = "Niestety, drużyna przegrała.";
            resultColor = "text-wine";
        } else {
            resultMessage = "Remis!";
            resultColor = "text-ochre";
        }
    } else if (winnersCount > 1) {
        resultMessage = "Remis!";
        resultColor = "text-ochre";
    } else if (iAmWinner) {
        resultMessage = "Gratulacje, wygrałeś!";
        resultColor = "text-felt-600";
    } else {
        resultMessage = "Niestety, tym razem się nie udało.";
        resultColor = "text-wine";
    }

    return (
        <div className="dialog-backdrop z-[150] animate-fade-in">
            <div className="panel panel-framed px-6 sm:px-8 py-8 flex flex-col items-center w-full max-w-xl max-h-[calc(100vh-2rem)] overflow-y-auto">
                <div className="eyebrow mb-1">Koniec gry</div>
                <h2 className={`title text-3xl sm:text-4xl mb-5 text-center ${resultColor}`}>{resultMessage}</h2>

                {isSiadanyMode ? (
                    <div className="grid grid-cols-2 w-full max-w-sm panel-section divide-x divide-paper-edge mb-6">
                        <div className="text-center py-3 border-t-4 border-t-navy rounded-tl">
                            <div className="eyebrow">Twoja drużyna</div>
                            <div className="title text-3xl text-ink tabular-nums">{myScore}</div>
                        </div>
                        <div className="text-center py-3 border-t-4 border-t-wine rounded-tr">
                            <div className="eyebrow">Przeciwnicy</div>
                            <div className="title text-3xl text-ink tabular-nums">{oppScore}</div>
                        </div>
                    </div>
                ) : (
                    <div className="flex justify-center gap-3 flex-wrap mb-6">
                        {standardPlayers.map((player) => {
                            const isWinner = player.score === maxStandardScore;
                            return (
                                <div
                                    key={player.nickname}
                                    className={`panel-section flex flex-col items-center px-4 py-3 min-w-[6.5rem] ${isWinner ? "border-brass shadow-[inset_0_0_0_1px_var(--color-brass)]" : ""}`}
                                >
                                    <Avatar avatar={player.avatar} seed={player.seed} size="md" />
                                    <p className={`text-xs mt-1 truncate max-w-[100px] ${player.isMe ? "font-bold text-ink" : "font-semibold text-ink-soft"}`}>
                                        {player.nickname}
                                    </p>
                                    <p className="title text-2xl text-ink tabular-nums">{player.score}</p>
                                </div>
                            );
                        })}
                    </div>
                )}

                <div className="w-full mb-6">
                    <ScoreTable gameUserCtx={gameUserCtx} gameMode={gameMode} />
                </div>

                <div className="flex flex-wrap justify-center gap-2">
                    {gameId && onReplay && (
                        <button className="btn btn-primary btn-lg" onClick={onReplay}>
                            Obejrzyj
                        </button>
                    )}
                    {gameId && (
                        <button
                            className="btn btn-secondary btn-lg"
                            onClick={() => {
                                const link = `${window.location.origin}/replay/${gameId}`;
                                navigator.clipboard.writeText(link).then(() => {
                                    setCopied(true);
                                    window.setTimeout(() => setCopied(false), 2000);
                                }).catch(() => undefined);
                            }}
                        >
                            {copied ? "Skopiowano" : "Kopiuj link"}
                        </button>
                    )}
                    {onRematch && (
                        <button className="btn btn-secondary btn-lg" onClick={onRematch}>
                            Rewanż
                        </button>
                    )}
                    <button className="btn btn-danger btn-lg" onClick={onLeave}>
                        Wyjdź z gry
                    </button>
                </div>
            </div>
        </div>
    );
};

export default EndGameModal;
