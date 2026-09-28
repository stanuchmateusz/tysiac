import { Chart } from "react-chartjs-2";
import type { UpdateContext } from "../pages/Models";
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    LineController,
    Tooltip,
    Legend,
    Filler,
} from "chart.js";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, LineController, Tooltip, Legend, Filler);

type Props = {
    gameUserCtx: UpdateContext["userCtx"] | null;
    gameMode?: number; // 0 = Siadany, 1 = Standard
};

type PlayerScoreColumn = {
    label: string;
    scores: number[];
    borderColor: string;
    backgroundColor: string;
    pointBackgroundColor: string;
    pointBorderColor: string;
    textColor: string;
};

const INK = "#2b241b";
const INK_MUTED = "#85765f";
const GRID = "rgba(205,187,148,0.6)";

const STANDARD_PLAYER_COLORS = [
    { border: "#2e5378", bg: "rgba(46,83,120,0.12)", point: "#2e5378", pointBorder: "#2e5378", text: "text-navy" },
    { border: "#8e2a33", bg: "rgba(142,42,51,0.12)", point: "#8e2a33", pointBorder: "#8e2a33", text: "text-wine" },
    { border: "#9a6b1f", bg: "rgba(154,107,31,0.12)", point: "#9a6b1f", pointBorder: "#9a6b1f", text: "text-ochre" },
];

const ScoreTable: React.FC<Props> = ({ gameUserCtx, gameMode }) => {
    const isSiadanyMode = gameMode === 0;

    const buildStandardColumns = (): PlayerScoreColumn[] => {
        if (!gameUserCtx) return [];

        const columns: PlayerScoreColumn[] = [
            {
                label: gameUserCtx.me?.nickname || "Ja",
                scores: gameUserCtx.myTeamScore || [],
                borderColor: STANDARD_PLAYER_COLORS[0].border,
                backgroundColor: STANDARD_PLAYER_COLORS[0].bg,
                pointBackgroundColor: STANDARD_PLAYER_COLORS[0].point,
                pointBorderColor: STANDARD_PLAYER_COLORS[0].pointBorder,
                textColor: STANDARD_PLAYER_COLORS[0].text,
            },
        ];

        gameUserCtx.otherPlayers?.forEach((player, idx) => {
            const colors = STANDARD_PLAYER_COLORS[(idx + 1) % STANDARD_PLAYER_COLORS.length];
            columns.push({
                label: player.nickname,
                scores: gameUserCtx.otherPlayersScores?.[idx] || [],
                borderColor: colors.border,
                backgroundColor: colors.bg,
                pointBackgroundColor: colors.point,
                pointBorderColor: colors.pointBorder,
                textColor: colors.text,
            });
        });

        return columns;
    };

    const standardColumns = !isSiadanyMode ? buildStandardColumns() : [];
    const myScoreRaw = gameUserCtx?.myTeamScore || [];
    const oppScoreRaw = gameUserCtx?.opponentScore || [];

    const allScoreArrays = isSiadanyMode
        ? [myScoreRaw, oppScoreRaw]
        : standardColumns.map((col) => col.scores);

    const rounds = allScoreArrays.length > 0 ? Math.min(...allScoreArrays.map((s) => s.length)) : 0;
    const dataPoints = Math.max(0, rounds - 1);
    const labels = Array.from({ length: dataPoints }).map((_, i) => i + 1);

    const getTrendColor = (current: number, previous: number | undefined, defaultColor: string) => {
        if (previous === undefined) return defaultColor;
        if (current > previous) return "text-felt-500 font-semibold";
        if (current < previous) return "text-wine-light font-semibold";
        return defaultColor;
    };

    const chartDatasets = isSiadanyMode
        ? [
              {
                  label: "Nasza drużyna",
                  data: myScoreRaw.slice(0, rounds).reverse().slice(1),
                  borderColor: STANDARD_PLAYER_COLORS[0].border,
                  backgroundColor: STANDARD_PLAYER_COLORS[0].bg,
                  tension: 0.3,
                  pointBackgroundColor: STANDARD_PLAYER_COLORS[0].point,
                  pointBorderColor: STANDARD_PLAYER_COLORS[0].pointBorder,
                  fill: true,
              },
              {
                  label: "Przeciwnicy",
                  data: oppScoreRaw.slice(0, rounds).reverse().slice(1),
                  borderColor: STANDARD_PLAYER_COLORS[1].border,
                  backgroundColor: STANDARD_PLAYER_COLORS[1].bg,
                  tension: 0.3,
                  pointBackgroundColor: STANDARD_PLAYER_COLORS[1].point,
                  pointBorderColor: STANDARD_PLAYER_COLORS[1].pointBorder,
                  fill: true,
              },
          ]
        : standardColumns.map((col) => ({
              label: col.label,
              data: col.scores.slice(0, rounds).reverse().slice(1),
              borderColor: col.borderColor,
              backgroundColor: col.backgroundColor,
              tension: 0.3,
              pointBackgroundColor: col.pointBackgroundColor,
              pointBorderColor: col.pointBorderColor,
              fill: true,
          }));

    const chartData = { labels, datasets: chartDatasets };

    const chartOptions = {
        responsive: true,
        plugins: {
            legend: {
                labels: {
                    color: INK,
                    font: { size: 13, weight: "bold" as const },
                    padding: 12,
                    boxWidth: 14,
                },
                position: "top" as const,
            },
            tooltip: {
                enabled: true,
                backgroundColor: "rgba(16, 41, 31, 0.95)",
                titleColor: "#f4ecdb",
                bodyColor: "#f4ecdb",
                borderColor: "#8f6f33",
                borderWidth: 1,
                padding: 10,
                displayColors: true,
            },
        },
        scales: {
            x: {
                title: { display: true, text: "Runda", color: INK_MUTED, font: { weight: "bold" as const } },
                ticks: { color: INK_MUTED },
                grid: { color: GRID },
            },
            y: {
                title: { display: true, text: "Punkty", color: INK_MUTED, font: { weight: "bold" as const } },
                ticks: { color: INK_MUTED },
                grid: { color: GRID },
                beginAtZero: true,
            },
        },
    };

    const renderSiadanyTable = () => {
        const myLabel = "Nasza drużyna";
        const oppLabel = "Przeciwnicy";

        return (
            <table className="data-table text-ink">
                <thead>
                    <tr>
                        <th className="text-left">Runda</th>
                        <th className="text-center text-navy">{myLabel}</th>
                        <th className="text-center">Różnica</th>
                        <th className="text-center text-wine">{oppLabel}</th>
                    </tr>
                </thead>
                <tbody>
                    {(gameUserCtx?.myTeamScore || [])
                        .map((_, i, arr) => {
                            const reversedIndex = arr.length - 1 - i;
                            const prevMy = arr[reversedIndex + 1];
                            const prevOpp = gameUserCtx?.opponentScore[reversedIndex + 1];

                            const myVal = arr[reversedIndex];
                            const oppVal = gameUserCtx?.opponentScore[reversedIndex] ?? 0;
                            const diff = Math.abs(myVal - oppVal);

                            const myColor = getTrendColor(myVal, prevMy, "text-ink");
                            const oppColor = getTrendColor(oppVal, prevOpp, "text-ink");

                            return i !== 0 ? (
                                <tr key={reversedIndex}>
                                    <td className="text-ink-muted">{i}</td>
                                    <td className={`text-center ${myColor}`}>{myVal}</td>
                                    <td className="text-center text-ink-muted">{diff}</td>
                                    <td className={`text-center ${oppColor}`}>{oppVal}</td>
                                </tr>
                            ) : null;
                        })}
                </tbody>
            </table>
        );
    };

    const renderStandardTable = () => (
        <table className="data-table text-ink">
            <thead>
                <tr>
                    <th className="text-left">Runda</th>
                    {standardColumns.map((col) => (
                        <th key={col.label} className={`text-center ${col.textColor}`}>
                            {col.label}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {rounds > 0 &&
                    Array.from({ length: rounds - 1 }).map((_, i) => {
                        const roundNum = i + 1;
                        const reversedIndex = rounds - 1 - roundNum;

                        return (
                            <tr key={roundNum}>
                                <td className="text-ink-muted">{roundNum}</td>
                                {standardColumns.map((col) => {
                                    const val = col.scores[reversedIndex] ?? 0;
                                    const prev = col.scores[reversedIndex + 1];
                                    const color = getTrendColor(val, prev, "text-ink");
                                    return (
                                        <td key={col.label} className={`text-center ${color}`}>
                                            {val}
                                        </td>
                                    );
                                })}
                            </tr>
                        );
                    })}
            </tbody>
        </table>
    );

    const showChart = chartDatasets.every((ds) => ds.data.length > 1);

    return (
        <div className="w-full">
            <div className="rounded border border-paper-edge bg-[#fffaf0] overflow-hidden">
                <div className="max-h-72 overflow-y-auto">
                    {isSiadanyMode ? renderSiadanyTable() : renderStandardTable()}
                    {rounds <= 1 && (
                        <p className="text-center text-sm text-ink-muted italic py-4">Jeszcze nie rozegrano żadnej rundy.</p>
                    )}
                </div>

                {showChart && (
                    <div className="border-t border-paper-edge p-3">
                        <Chart type="line" data={chartData} options={chartOptions} height={160} />
                    </div>
                )}
            </div>
        </div>
    );
};

export default ScoreTable;
