import type React from "react";
import type { Player, RoundSummary } from "../../pages/Models";
import { SUIT_ICONS, SUIT_VALUES } from "../../utils/CardUtils";
import FloatingWindow from "../FloatingWindow";

type RoundSummaryProps = {
    roundSummary: RoundSummary | null,
    gameMode?: number,
    otherPlayers?: Player[],
    onClose?: () => void,
}

const RED_SUITS = [3, 4];

const renderMelds = (suits: number[]) =>
    suits.length > 0 ? (
        <span className="flex flex-wrap justify-end gap-x-2">
            {suits.map((suit, idx) => (
                <span key={idx} className="tabular-nums">
                    <span className={RED_SUITS.includes(suit) ? "text-wine" : "text-ink"}>{SUIT_ICONS[suit]}</span> {SUIT_VALUES[suit]}
                </span>
            ))}
        </span>
    ) : (
        <span className="text-ink-muted">brak</span>
    );

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="flex justify-between gap-3 py-1.5 border-b border-paper-edge/60 last:border-b-0">
        <span className="text-ink-soft">{label}</span>
        <span className="font-semibold text-ink text-right tabular-nums">{children}</span>
    </div>
);

const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`);

const FinalRow = ({ label, value, accent }: { label: string; value: number; accent: string }) => (
    <div className={`flex justify-between items-baseline px-3 py-2 rounded border-l-4 ${accent} bg-paper-2 mt-2`}>
        <span className="font-semibold text-ink">{label}</span>
        <span className={`title text-xl tabular-nums ${value < 0 ? "text-wine" : "text-felt-600"}`}>{signed(value)}</span>
    </div>
);

const RoundSummaryModal: React.FC<RoundSummaryProps> = ({ roundSummary, gameMode, otherPlayers, onClose }) => {
    if (!roundSummary) return null;

    const isSiadanyMode = gameMode === 0;
    const accents = ["border-navy", "border-wine", "border-ochre"];

    const renderPlayerSection = (
        title: string,
        scoreFromCards: number,
        meldSuits: number[],
        finalScore: number,
        accent: string,
    ) => (
        <div key={title} className="mt-3 first:mt-0">
            <div className="eyebrow mb-0.5">{title}</div>
            <Row label="Punkty z kart">{scoreFromCards}</Row>
            <Row label="Meldunki">{renderMelds(meldSuits)}</Row>
            <FinalRow label="Zmiana punktów" value={finalScore} accent={accent} />
        </div>
    );

    return (
        <FloatingWindow title="Podsumowanie rundy" onClose={onClose} anchor="top-left" storageKey="round-summary" width={340}>
            <div className="text-sm">
                <Row label="Zakład rundy">{roundSummary.roundBet}</Row>
                <Row label="Czy my graliśmy?">
                    <span className={roundSummary.didWeWonBet ? "text-felt-600" : "text-wine"}>
                        {roundSummary.didWeWonBet ? "Tak" : "Nie"}
                    </span>
                </Row>

                {isSiadanyMode ? (
                    <div className="mt-3">
                        <Row label="Nasze punkty z kart">{roundSummary.myTeamScoreFromCards}</Row>
                        <Row label="Punkty przeciwnika z kart">{roundSummary.opponentScoreFromCards}</Row>
                        <Row label="Nasze meldunki">{renderMelds(roundSummary.myTeamMeldSuits)}</Row>
                        <Row label="Meldunki przeciwnika">{renderMelds(roundSummary.opponentMeldSuits)}</Row>
                        <FinalRow label="Nasz wynik" value={roundSummary.myTeamFinalScore} accent="border-navy" />
                        <FinalRow label="Wynik przeciwnika" value={roundSummary.opponentFinalScore} accent="border-wine" />
                    </div>
                ) : (
                    <div className="mt-3">
                        {renderPlayerSection(
                            "Twój wynik",
                            roundSummary.myTeamScoreFromCards,
                            roundSummary.myTeamMeldSuits,
                            roundSummary.myTeamFinalScore,
                            accents[0],
                        )}
                        {(otherPlayers || []).map((player, idx) =>
                            renderPlayerSection(
                                player.nickname,
                                roundSummary.otherPlayersScoreFromCards?.[idx] ?? 0,
                                roundSummary.otherPlayersMeldSuits?.[idx] ?? [],
                                roundSummary.otherPlayersFinalScores?.[idx] ?? 0,
                                accents[(idx + 1) % accents.length],
                            )
                        )}
                    </div>
                )}
            </div>
        </FloatingWindow>
    );
};

export default RoundSummaryModal;
