import { type JSX } from "solid-js";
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
        <span class="flex flex-wrap justify-end gap-x-2">
            {suits.map((suit) => (
                <span class="tabular-nums">
                    <span class={RED_SUITS.includes(suit) ? "text-wine" : "text-ink"}>{SUIT_ICONS[suit]}</span> {SUIT_VALUES[suit]}
                </span>
            ))}
        </span>
    ) : (
        <span class="text-ink-muted">brak</span>
    );

const Row = (props: { label: string; children: JSX.Element }) => (
    <div class="flex justify-between gap-3 py-1.5 border-b border-paper-edge/60 last:border-b-0">
        <span class="text-ink-soft">{props.label}</span>
        <span class="font-semibold text-ink text-right tabular-nums">{props.children}</span>
    </div>
);

const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`);

const FinalRow = (props: { label: string; value: number; accent: string }) => (
    <div class={`flex justify-between items-baseline px-3 py-2 rounded border-l-4 ${props.accent} bg-paper-2 mt-2`}>
        <span class="font-semibold text-ink">{props.label}</span>
        <span class={`title text-xl tabular-nums ${props.value < 0 ? "text-wine" : "text-felt-600"}`}>{signed(props.value)}</span>
    </div>
);

const RoundSummaryModal = (props: RoundSummaryProps) => {

    const isSiadanyMode = () => props.gameMode === 0;
    const accents = ["border-navy", "border-wine", "border-ochre"];

    const renderPlayerSection = (
        title: string,
        scoreFromCards: number,
        meldSuits: number[],
        finalScore: number,
        accent: string,
    ) => (
        <div class="mt-3 first:mt-0">
            <div class="eyebrow mb-0.5">{title}</div>
            <Row label="Punkty z kart">{scoreFromCards}</Row>
            <Row label="Meldunki">{renderMelds(meldSuits)}</Row>
            <FinalRow label="Zmiana punktów" value={finalScore} accent={accent} />
        </div>
    );

    return <>{!props.roundSummary ? null : (
        <FloatingWindow title="Podsumowanie rundy" onClose={props.onClose} anchor="top-left" storageKey="round-summary" width={340}>
            <div class="text-sm">
                <Row label="Zakład rundy">{props.roundSummary.roundBet}</Row>
                <Row label="Czy my graliśmy?">
                    <span class={props.roundSummary.didWeWonBet ? "text-felt-600" : "text-wine"}>
                        {props.roundSummary.didWeWonBet ? "Tak" : "Nie"}
                    </span>
                </Row>

                {isSiadanyMode() ? (
                    <div class="mt-3">
                        <Row label="Nasze punkty z kart">{props.roundSummary.myTeamScoreFromCards}</Row>
                        <Row label="Punkty przeciwnika z kart">{props.roundSummary.opponentScoreFromCards}</Row>
                        <Row label="Nasze meldunki">{renderMelds(props.roundSummary.myTeamMeldSuits)}</Row>
                        <Row label="Meldunki przeciwnika">{renderMelds(props.roundSummary.opponentMeldSuits)}</Row>
                        <FinalRow label="Nasz wynik" value={props.roundSummary.myTeamFinalScore} accent="border-navy" />
                        <FinalRow label="Wynik przeciwnika" value={props.roundSummary.opponentFinalScore} accent="border-wine" />
                    </div>
                ) : (
                    <div class="mt-3">
                        {renderPlayerSection(
                            "Twój wynik",
                            props.roundSummary.myTeamScoreFromCards,
                            props.roundSummary.myTeamMeldSuits,
                            props.roundSummary.myTeamFinalScore,
                            accents[0],
                        )}
                        {(props.otherPlayers || []).map((player, idx) =>
                            renderPlayerSection(
                                player.nickname,
                                props.roundSummary!.otherPlayersScoreFromCards?.[idx] ?? 0,
                                props.roundSummary!.otherPlayersMeldSuits?.[idx] ?? [],
                                props.roundSummary!.otherPlayersFinalScores?.[idx] ?? 0,
                                accents[(idx + 1) % accents.length],
                            )
                        )}
                    </div>
                )}
            </div>
        </FloatingWindow>
    )}</>;
};

export default RoundSummaryModal;
