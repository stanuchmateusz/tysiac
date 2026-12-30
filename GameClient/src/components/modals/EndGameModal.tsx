import { createSignal } from "solid-js";
import ScoreTable from "../ScoreTable";
import Avatar from "../Avatar";
import type { GameUserContext, Player, RematchVoteState } from "../../pages/Models";

interface EndGameModalProps {
    open: boolean;
    gameUserCtx: GameUserContext | null;
    gameMode?: number;
    gameId?: string;
    rematchVote?: RematchVoteState | null;
    onLeave: () => void;
    onReplay?: () => void;
    onVoteRematch: (accept: boolean) => void;
    onCancelRematch: () => void;
}

const EndGameModal = (props: EndGameModalProps) => {
    const [copied, setCopied] = createSignal(false);

    const isSiadanyMode = () => props.gameMode === 0;
    const myScore = () => props.gameUserCtx?.myTeamScore[0] ?? 0;
    const oppScore = () => props.gameUserCtx?.opponentScore[0] ?? 0;

    const standardPlayers = () => !isSiadanyMode()
        ? [
              {
                  nickname: props.gameUserCtx?.me?.nickname || "Ja",
                  score: myScore(),
                  isMe: true,
                  avatar: props.gameUserCtx?.me?.avatar,
                  seed: props.gameUserCtx?.me?.id || props.gameUserCtx?.me?.nickname || "me",
              },
              ...(props.gameUserCtx?.otherPlayers || []).map((player: Player, idx: number) => ({
                  nickname: player.nickname,
                  score: props.gameUserCtx?.otherPlayersScores?.[idx]?.[0] ?? 0,
                  isMe: false,
                  avatar: player.avatar,
                  seed: player.id || player.nickname,
              })),
          ]
        : [];

    const maxStandardScore = () => standardPlayers().length > 0 ? Math.max(...standardPlayers().map((p) => p.score)) : 0;
    const winnersCount = () => standardPlayers().filter((p) => p.score === maxStandardScore()).length;
    const iAmWinner = () => !isSiadanyMode() && standardPlayers().some((p) => p.isMe && p.score === maxStandardScore());

    const result = (): [message: string, color: string] => {
        const WON = "text-felt-600", LOST = "text-wine", DRAW = "text-ochre";
        if (isSiadanyMode()) {
            if (myScore() > oppScore()) return ["Gratulacje, drużyna wygrała!", WON];
            if (myScore() < oppScore()) return ["Niestety, drużyna przegrała.", LOST];
            return ["Remis!", DRAW];
        }
        if (winnersCount() > 1) return ["Remis!", DRAW];
        return iAmWinner() ? ["Gratulacje, wygrałeś!", WON] : ["Niestety, tym razem się nie udało.", LOST];
    };

    const myId = () => props.gameUserCtx?.me?.id;
    const myNickname = () => props.gameUserCtx?.me?.nickname;
    const hasVoted = () => Boolean(
        props.rematchVote &&
            ((myId() && props.rematchVote.votedPlayerIds?.includes(myId()!)) ||
                (myNickname() && props.rematchVote.votedPlayerNicknames?.includes(myNickname()!)))
    );
    const hasDeclined = () => Boolean(
        props.rematchVote &&
            ((myId() && props.rematchVote.declinedPlayerIds?.includes(myId()!)) ||
                (myNickname() && props.rematchVote.declinedPlayerNicknames?.includes(myNickname()!)))
    );

    const isMultiplayerVote = () => Boolean(props.rematchVote && props.rematchVote.votesNeeded > 1);
    const votesCount = () => props.rematchVote?.votesCount ?? 0;
    const votesNeeded = () => props.rematchVote?.votesNeeded ?? 1;

    return <>{!props.open ? null : (
        <div class="dialog-backdrop z-[150] animate-fade-in">
            <div class="panel panel-framed px-6 sm:px-8 py-8 flex flex-col items-center w-full max-w-xl max-h-[calc(100vh-2rem)] overflow-y-auto">
                <div class="eyebrow mb-1">Koniec gry</div>
                <h2 class={`title text-3xl sm:text-4xl mb-5 text-center ${result()[1]}`}>{result()[0]}</h2>

                {isSiadanyMode() ? (
                    <div class="grid grid-cols-2 w-full max-w-sm panel-section divide-x divide-paper-edge mb-6">
                        <div class="text-center py-3 border-t-4 border-t-navy rounded-tl">
                            <div class="eyebrow">Twoja drużyna</div>
                            <div class="title text-3xl text-ink tabular-nums">{myScore()}</div>
                        </div>
                        <div class="text-center py-3 border-t-4 border-t-wine rounded-tr">
                            <div class="eyebrow">Przeciwnicy</div>
                            <div class="title text-3xl text-ink tabular-nums">{oppScore()}</div>
                        </div>
                    </div>
                ) : (
                    <div class="flex justify-center gap-3 flex-wrap mb-6">
                        {standardPlayers().map((player) => {
                            const isWinner = player.score === maxStandardScore();
                            return (
                                <div
                                    class={`panel-section flex flex-col items-center px-4 py-3 min-w-[6.5rem] ${isWinner ? "border-brass shadow-[inset_0_0_0_1px_var(--color-brass)]" : ""}`}
                                >
                                    <Avatar avatar={player.avatar} seed={player.seed} size="md" />
                                    <p class={`text-xs mt-1 truncate max-w-[100px] ${player.isMe ? "font-bold text-ink" : "font-semibold text-ink-soft"}`}>
                                        {player.nickname}
                                    </p>
                                    <p class="title text-2xl text-ink tabular-nums">{player.score}</p>
                                </div>
                            );
                        })}
                    </div>
                )}

                <div class="w-full mb-6">
                    <ScoreTable gameUserCtx={props.gameUserCtx} gameMode={props.gameMode} />
                </div>

                {isMultiplayerVote() && (
                    <div class="w-full panel-section p-3.5 mb-5 bg-[#fffaf0]/90 border border-paper-edge flex flex-col gap-2 rounded">
                        <div class="flex items-center justify-between">
                            <div class="flex items-center gap-2">
                                <span class="eyebrow text-ink">Głosowanie za rewanżem</span>
                                {hasVoted() && (
                                    <span class="chip text-[11px] py-0 px-2 border-felt-600/40 text-felt-700 bg-felt-50">
                                        Twój głos: Za
                                    </span>
                                )}
                                {hasDeclined() && (
                                    <span class="chip text-[11px] py-0 px-2 border-wine/40 text-wine bg-wine/5">
                                        Twój głos: Odrzucono
                                    </span>
                                )}
                            </div>
                            <span class="text-sm font-semibold text-ink tabular-nums">
                                {votesCount()}/{votesNeeded()}
                            </span>
                        </div>

                        <div class="w-full h-2 rounded-full bg-paper-edge/40 overflow-hidden">
                            <div
                                class="h-full bg-felt-600 transition-all duration-300 rounded-full"
                                style={{ width: `${Math.min(100, (votesCount() / votesNeeded()) * 100)}%` }}
                            />
                        </div>

                        <div class="flex flex-wrap items-center gap-1.5 text-xs">
                            {props.rematchVote?.votedPlayerNicknames.map((nick) => (
                                <span class="chip text-[11px] py-0.5 px-2 bg-felt-100 text-felt-800 border-felt-400">
                                    ✓ {nick}
                                </span>
                            ))}
                            {props.rematchVote?.declinedPlayerNicknames.map((nick) => (
                                <span class="chip text-[11px] py-0.5 px-2 bg-wine/10 text-wine border-wine/30">
                                    ✗ {nick}
                                </span>
                            ))}
                            {props.rematchVote && props.rematchVote.declinedPlayerNicknames.length > 0 && (
                                <p class="w-full text-xs text-wine italic mt-0.5">
                                    {props.rematchVote.declinedPlayerNicknames.join(", ")} odrzucił(a) rewanż.
                                </p>
                            )}
                            {votesCount() < votesNeeded() && props.rematchVote && props.rematchVote.declinedPlayerNicknames.length === 0 && (
                                <p class="text-xs text-ink-muted italic">
                                    Wszyscy gracze muszą zagłosować, aby rozpocząć rewanż.
                                </p>
                            )}
                        </div>
                    </div>
                )}

                <div class="flex flex-wrap justify-center gap-2">
                    {props.gameId && props.onReplay && (
                        <button class="btn btn-primary btn-lg" onClick={props.onReplay}>
                            Obejrzyj
                        </button>
                    )}
                    {props.gameId && (
                        <button
                            class="btn btn-secondary btn-lg"
                            onClick={() => {
                                const link = `${window.location.origin}/replay/${props.gameId}`;
                                navigator.clipboard.writeText(link).then(() => {
                                    setCopied(true);
                                    window.setTimeout(() => setCopied(false), 2000);
                                }).catch(() => undefined);
                            }}
                        >
                            {copied() ? "Skopiowano" : "Kopiuj link"}
                        </button>
                    )}

                    {(
                        isMultiplayerVote() ? (
                            hasVoted() ? (
                                <button
                                    class="btn btn-secondary btn-lg flex items-center gap-2 border-felt-600 text-felt-700"
                                    onClick={props.onCancelRematch}
                                    title="Kliknij, aby cofnąć swój głos na rewanż"
                                >
                                    <span class="inline-block w-2 h-2 rounded-full bg-felt-600 animate-pulse" />
                                    Czekam na graczy ({votesCount()}/{votesNeeded()}) · Cofnij
                                </button>
                            ) : hasDeclined() ? (
                                <button
                                    class="btn btn-primary btn-lg"
                                    onClick={() => props.onVoteRematch(true)}
                                >
                                    Zmień zdanie (Rewanż)
                                </button>
                            ) : (
                                <>
                                    <button
                                        class="btn btn-primary btn-lg"
                                        onClick={() => props.onVoteRematch(true)}
                                    >
                                        Rewanż ({votesCount()}/{votesNeeded()})
                                    </button>
                                    <button
                                        class="btn btn-secondary btn-lg text-wine"
                                        onClick={() => props.onVoteRematch(false)}
                                        title="Odrzuć rewanż"
                                    >
                                        Odrzuć
                                    </button>
                                </>
                            )
                        ) : (
                            <button
                                class="btn btn-secondary btn-lg"
                                onClick={() => props.onVoteRematch(true)}
                            >
                                Rewanż
                            </button>
                        )
                    )}

                    <button class="btn btn-danger btn-lg" onClick={props.onLeave}>
                        Wyjdź z gry
                    </button>
                </div>
            </div>
        </div>
    )}</>;
};

export default EndGameModal;
