import { useState } from "react";
import ScoreTable from "../ScoreTable";
import Avatar from "../Avatar";
import type { Player, RematchVoteState } from "../../pages/Models";

interface EndGameModalProps {
    open: boolean;
    gameUserCtx: any;
    gameMode?: number;
    gameId?: string;
    rematchVote?: RematchVoteState | null;
    onLeave: () => void;
    onReplay?: () => void;
    onRematch?: () => void;
    onVoteRematch?: (accept?: boolean) => void;
    onCancelRematch?: () => void;
    onDeclineRematch?: () => void;
}

const EndGameModal: React.FC<EndGameModalProps> = ({
    open,
    gameUserCtx,
    gameMode,
    gameId,
    rematchVote,
    onLeave,
    onReplay,
    onRematch,
    onVoteRematch,
    onCancelRematch,
    onDeclineRematch,
}) => {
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

    const myId = gameUserCtx?.me?.id;
    const myNickname = gameUserCtx?.me?.nickname;
    const hasVoted = Boolean(
        rematchVote &&
            ((myId && rematchVote.votedPlayerIds?.includes(myId)) ||
                (myNickname && rematchVote.votedPlayerNicknames?.includes(myNickname)))
    );
    const hasDeclined = Boolean(
        rematchVote &&
            ((myId && rematchVote.declinedPlayerIds?.includes(myId)) ||
                (myNickname && rematchVote.declinedPlayerNicknames?.includes(myNickname)))
    );

    const isMultiplayerVote = Boolean(rematchVote && rematchVote.votesNeeded > 1);
    const votesCount = rematchVote?.votesCount ?? 0;
    const votesNeeded = rematchVote?.votesNeeded ?? 1;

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

                {isMultiplayerVote && (
                    <div className="w-full panel-section p-3.5 mb-5 bg-[#fffaf0]/90 border border-paper-edge flex flex-col gap-2 rounded">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <span className="eyebrow text-ink">Głosowanie za rewanżem</span>
                                {hasVoted && (
                                    <span className="chip text-[11px] py-0 px-2 border-felt-600/40 text-felt-700 bg-felt-50">
                                        Twój głos: Za
                                    </span>
                                )}
                                {hasDeclined && (
                                    <span className="chip text-[11px] py-0 px-2 border-wine/40 text-wine bg-wine/5">
                                        Twój głos: Odrzucono
                                    </span>
                                )}
                            </div>
                            <span className="text-sm font-semibold text-ink tabular-nums">
                                {votesCount}/{votesNeeded}
                            </span>
                        </div>

                        <div className="w-full h-2 rounded-full bg-paper-edge/40 overflow-hidden">
                            <div
                                className="h-full bg-felt-600 transition-all duration-300 rounded-full"
                                style={{ width: `${Math.min(100, (votesCount / votesNeeded) * 100)}%` }}
                            />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            {rematchVote?.votedPlayerNicknames.map((nick) => (
                                <span key={nick} className="chip text-[11px] py-0.5 px-2 bg-felt-100 text-felt-800 border-felt-400">
                                    ✓ {nick}
                                </span>
                            ))}
                            {rematchVote?.declinedPlayerNicknames.map((nick) => (
                                <span key={nick} className="chip text-[11px] py-0.5 px-2 bg-wine/10 text-wine border-wine/30">
                                    ✗ {nick}
                                </span>
                            ))}
                            {rematchVote && rematchVote.declinedPlayerNicknames.length > 0 && (
                                <p className="w-full text-xs text-wine italic mt-0.5">
                                    {rematchVote.declinedPlayerNicknames.join(", ")} odrzucił(a) rewanż.
                                </p>
                            )}
                            {votesCount < votesNeeded && rematchVote && rematchVote.declinedPlayerNicknames.length === 0 && (
                                <p className="text-xs text-ink-muted italic">
                                    Wszyscy gracze muszą zagłosować, aby rozpocząć rewanż.
                                </p>
                            )}
                        </div>
                    </div>
                )}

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

                    {onVoteRematch ? (
                        isMultiplayerVote ? (
                            hasVoted ? (
                                <button
                                    className="btn btn-secondary btn-lg flex items-center gap-2 border-felt-600 text-felt-700"
                                    onClick={onCancelRematch}
                                    title="Kliknij, aby cofnąć swój głos na rewanż"
                                >
                                    <span className="inline-block w-2 h-2 rounded-full bg-felt-600 animate-pulse" />
                                    Czekam na graczy ({votesCount}/{votesNeeded}) · Cofnij
                                </button>
                            ) : hasDeclined ? (
                                <button
                                    className="btn btn-primary btn-lg"
                                    onClick={() => onVoteRematch(true)}
                                >
                                    Zmień zdanie (Rewanż)
                                </button>
                            ) : (
                                <>
                                    <button
                                        className="btn btn-primary btn-lg"
                                        onClick={() => onVoteRematch(true)}
                                    >
                                        Rewanż ({votesCount}/{votesNeeded})
                                    </button>
                                    <button
                                        className="btn btn-secondary btn-lg text-wine"
                                        onClick={() => (onDeclineRematch ? onDeclineRematch() : onVoteRematch(false))}
                                        title="Odrzuć rewanż"
                                    >
                                        Odrzuć
                                    </button>
                                </>
                            )
                        ) : (
                            <button
                                className="btn btn-secondary btn-lg"
                                onClick={() => onVoteRematch(true)}
                            >
                                Rewanż
                            </button>
                        )
                    ) : (
                        onRematch && (
                            <button className="btn btn-secondary btn-lg" onClick={onRematch}>
                                Rewanż
                            </button>
                        )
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
