import type React from "react";
import type { Player, RoundSummary } from "../../pages/Models";
import { SUIT_ICONS, SUIT_VALUES } from "../../utils/CardUtils";

type RoundSummaryProps = {
    roundSummary: RoundSummary | null,
    gameMode?: number,
    otherPlayers?: Player[],
}

const renderMelds = (suits: number[], colorClass: string) => (
    <span className={`${colorClass} text-xs`}>
        {suits.length > 0
            ? suits.map((suit) => `${SUIT_ICONS[suit]} ${SUIT_VALUES[suit]}`).join("  ")
            : "Brak"}
    </span>
);

const RoundSummaryModal: React.FC<RoundSummaryProps> = ({ roundSummary, gameMode, otherPlayers }) => {
    if (!roundSummary) return null;

    const isSiadanyMode = gameMode === 0;

    const renderPlayerSection = (
        title: string,
        scoreFromCards: number,
        meldSuits: number[],
        finalScore: number,
        accent: "emerald" | "orange" | "violet",
    ) => {
        const colors = {
            emerald: {
                cards: "text-emerald-300",
                melds: "text-emerald-300",
                finalLabel: "text-emerald-200",
                finalBg: "from-emerald-500/20 to-emerald-500/10 border-emerald-400/30",
                finalValue: finalScore > 0 ? "text-emerald-300" : "text-red-300",
            },
            orange: {
                cards: "text-orange-300",
                melds: "text-orange-300",
                finalLabel: "text-orange-200",
                finalBg: "from-orange-500/20 to-orange-500/10 border-orange-400/30",
                finalValue: finalScore > 0 ? "text-orange-300" : "text-slate-300",
            },
            violet: {
                cards: "text-violet-300",
                melds: "text-violet-300",
                finalLabel: "text-violet-200",
                finalBg: "from-violet-500/20 to-violet-500/10 border-violet-400/30",
                finalValue: finalScore > 0 ? "text-violet-300" : "text-slate-300",
            },
        }[accent];

        return (
            <div className="space-y-2 border-t border-slate-700/50 pt-3 mt-3 first:border-t-0 first:pt-0 first:mt-0">
                <p className="font-semibold text-slate-200 text-sm">{title}</p>
                <div className="flex justify-between bg-slate-800/40 rounded-lg px-3 py-2 border border-slate-700/50">
                    <span className="font-semibold text-slate-300">Wynik z kart:</span>
                    <span className={colors.cards}>{scoreFromCards}</span>
                </div>
                <div className="bg-slate-800/40 rounded-lg px-3 py-2 border border-slate-700/50">
                    <span className="font-semibold text-slate-300">Meldunki:</span>{" "}
                    {renderMelds(meldSuits, colors.melds)}
                </div>
                <div className={`flex justify-between bg-gradient-to-r ${colors.finalBg} rounded-lg px-3 py-2 border mt-1`}>
                    <span className={`font-semibold ${colors.finalLabel}`}>Zmiana punktów:</span>
                    <span className={`font-bold ${colors.finalValue}`}>{finalScore}</span>
                </div>
            </div>
        );
    };

    return (
        <div className="absolute top-24 left-4 z-40 animate-fade-in">
            <div className="backdrop-blur-md bg-gradient-to-br from-slate-900/90 via-slate-800/90 to-slate-900/90 rounded-2xl p-6 shadow-2xl border border-slate-600/50 min-w-[320px] max-w-sm max-h-[80vh] overflow-y-auto">
                <h2 className="text-xl font-bold mb-4 text-transparent bg-clip-text bg-gradient-to-r from-emerald-300 to-cyan-300 drop-shadow text-center">
                    Podsumowanie rundy
                </h2>

                <div className="space-y-3 text-sm">
                    <div className="flex justify-between bg-slate-800/40 rounded-lg px-3 py-2 border border-slate-700/50">
                        <span className="font-semibold text-slate-300">Zakład rundy:</span>
                        <span className="text-slate-200">{roundSummary.roundBet}</span>
                    </div>

                    <div className="flex justify-between bg-slate-800/40 rounded-lg px-3 py-2 border border-slate-700/50">
                        <span className="font-semibold text-slate-300">Czy my graliśmy?</span>
                        <span className={roundSummary.didWeWonBet ? "text-emerald-300 font-semibold" : "text-red-300"}>
                            {roundSummary.didWeWonBet ? "Tak" : "Nie"}
                        </span>
                    </div>

                    {isSiadanyMode ? (
                        <>
                            <div className="flex justify-between bg-slate-800/40 rounded-lg px-3 py-2 border border-slate-700/50">
                                <span className="font-semibold text-slate-300">Nasz wynik z kart:</span>
                                <span className="text-emerald-300">{roundSummary.myTeamScoreFromCards}</span>
                            </div>

                            <div className="flex justify-between bg-slate-800/40 rounded-lg px-3 py-2 border border-slate-700/50">
                                <span className="font-semibold text-slate-300">Karty przeciwnika:</span>
                                <span className="text-orange-300">{roundSummary.opponentScoreFromCards}</span>
                            </div>

                            <div className="bg-slate-800/40 rounded-lg px-3 py-2 border border-slate-700/50">
                                <span className="font-semibold text-slate-300">Nasze meldunki:</span>{" "}
                                {renderMelds(roundSummary.myTeamMeldSuits, "text-emerald-300")}
                            </div>

                            <div className="bg-slate-800/40 rounded-lg px-3 py-2 border border-slate-700/50">
                                <span className="font-semibold text-slate-300">Meldunki przeciwnika:</span>{" "}
                                {renderMelds(roundSummary.opponentMeldSuits, "text-orange-300")}
                            </div>

                            <div className="flex justify-between bg-gradient-to-r from-emerald-500/20 to-emerald-500/10 rounded-lg px-3 py-2 border border-emerald-400/30 mt-2">
                                <span className="font-semibold text-emerald-200">Finalny wynik:</span>
                                <span className={`font-bold ${roundSummary.myTeamFinalScore > 0 ? "text-emerald-300" : "text-red-300"}`}>
                                    {roundSummary.myTeamFinalScore}
                                </span>
                            </div>

                            <div className="flex justify-between bg-gradient-to-r from-orange-500/20 to-orange-500/10 rounded-lg px-3 py-2 border border-orange-400/30">
                                <span className="font-semibold text-orange-200">Wynik przeciwnika:</span>
                                <span className={`font-bold ${roundSummary.opponentFinalScore > 0 ? "text-orange-300" : "text-slate-300"}`}>
                                    {roundSummary.opponentFinalScore}
                                </span>
                            </div>
                        </>
                    ) : (
                        <>
                            {renderPlayerSection(
                                "Twój wynik",
                                roundSummary.myTeamScoreFromCards,
                                roundSummary.myTeamMeldSuits,
                                roundSummary.myTeamFinalScore,
                                "emerald",
                            )}
                            {(otherPlayers || []).map((player, idx) => {
                                const accents: Array<"orange" | "violet"> = ["orange", "violet"];
                                return renderPlayerSection(
                                    player.nickname,
                                    roundSummary.otherPlayersScoreFromCards?.[idx] ?? 0,
                                    roundSummary.otherPlayersMeldSuits?.[idx] ?? [],
                                    roundSummary.otherPlayersFinalScores?.[idx] ?? 0,
                                    accents[idx % accents.length],
                                );
                            })}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

export default RoundSummaryModal;
