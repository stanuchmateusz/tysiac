import type React from "react";
import type { RoundSummary } from "../../pages/Models";
import { SUIT_ICONS, SUIT_VALUES } from "../../utils/CardUtils";

type RoundSummaryProps = {
    roundSummary: RoundSummary | null,
}

const RoundSummaryModal: React.FC<RoundSummaryProps> = ({ roundSummary }) => {
    if (!roundSummary) return null;

    return (
        <div className="absolute top-24 left-4 z-40 animate-fade-in">
            <div className="backdrop-blur-md bg-gradient-to-br from-slate-900/90 via-slate-800/90 to-slate-900/90 rounded-2xl p-6 shadow-2xl border border-slate-600/50 min-w-[320px] max-w-sm">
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
                        <span className="text-emerald-300 text-xs">
                            {roundSummary.myTeamMeldSuits.length > 0
                                ? roundSummary.myTeamMeldSuits.map(
                                    suit => `${SUIT_ICONS[suit]} ${SUIT_VALUES[suit]}`
                                ).join("  ")
                                : "Brak"}
                        </span>
                    </div>

                    <div className="bg-slate-800/40 rounded-lg px-3 py-2 border border-slate-700/50">
                        <span className="font-semibold text-slate-300">Meldunki przeciwnika:</span>{" "}
                        <span className="text-orange-300 text-xs">
                            {roundSummary.opponentMeldSuits.length > 0
                                ? roundSummary.opponentMeldSuits.map(
                                    suit => `${SUIT_ICONS[suit]} ${SUIT_VALUES[suit]}`
                                ).join("  ")
                                : "Brak"}
                        </span>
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
                </div>
            </div>
        </div>
    );
};

export default RoundSummaryModal;
