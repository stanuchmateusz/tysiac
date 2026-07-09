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

const STANDARD_PLAYER_COLORS = [
    { border: "#06b6d4", bg: "rgba(6,182,212,0.2)", point: "#06b6d4", pointBorder: "#0891b2", text: "text-cyan-200" },
    { border: "#f97316", bg: "rgba(249,115,22,0.2)", point: "#f97316", pointBorder: "#c2410c", text: "text-orange-200" },
    { border: "#a78bfa", bg: "rgba(167,139,250,0.2)", point: "#a78bfa", pointBorder: "#7c3aed", text: "text-violet-200" },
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
        if (current > previous) return "text-emerald-400 font-semibold";
        if (current < previous) return "text-red-400 font-semibold";
        return defaultColor;
    };

    const chartDatasets = isSiadanyMode
        ? [
              {
                  label: "Nasza drużyna",
                  data: myScoreRaw.slice(0, rounds).reverse().slice(1),
                  borderColor: "#38bdf8",
                  backgroundColor: "rgba(56,189,248,0.2)",
                  tension: 0.3,
                  pointBackgroundColor: "#38bdf8",
                  pointBorderColor: "#0ea5e9",
                  fill: true,
              },
              {
                  label: "Przeciwnicy",
                  data: oppScoreRaw.slice(0, rounds).reverse().slice(1),
                  borderColor: "#f472b6",
                  backgroundColor: "rgba(244,114,182,0.2)",
                  tension: 0.3,
                  pointBackgroundColor: "#f472b6",
                  pointBorderColor: "#be185d",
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
                    color: "#fff",
                    font: { size: 14, weight: "bold" as const },
                    padding: 15,
                },
                position: "top" as const,
            },
            tooltip: {
                enabled: true,
                backgroundColor: "rgba(15, 23, 42, 0.9)",
                titleColor: "#fff",
                bodyColor: "#fff",
                borderColor: "#475569",
                borderWidth: 1,
                padding: 12,
                displayColors: true,
            },
        },
        scales: {
            x: {
                title: { display: true, text: "Runda", color: "#fff", font: { weight: "bold" as const } },
                ticks: { color: "#cbd5e1" },
                grid: { color: "#475569" },
            },
            y: {
                title: { display: true, text: "Punkty", color: "#fff", font: { weight: "bold" as const } },
                ticks: { color: "#cbd5e1" },
                grid: { color: "#475569" },
                beginAtZero: true,
            },
        },
    };

    const renderSiadanyTable = () => {
        const myLabel = "Nasza drużyna";
        const oppLabel = "Przeciwnicy";

        return (
            <table className="w-full text-white text-sm">
                <thead className="sticky top-0 z-10 bg-gradient-to-r from-slate-800/60 to-slate-700/60 border-b border-slate-600/30 backdrop-blur-sm">
                    <tr>
                        <th className="px-4 py-3 text-left font-semibold text-slate-200">Runda</th>
                        <th className="px-4 py-3 text-center font-semibold text-cyan-300">{myLabel}</th>
                        <th className="px-4 py-3 text-center font-semibold text-slate-300">Różnica</th>
                        <th className="px-4 py-3 text-center font-semibold text-orange-300">{oppLabel}</th>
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

                            const myColor = getTrendColor(myVal, prevMy, "text-cyan-200");
                            const oppColor = getTrendColor(oppVal, prevOpp, "text-orange-200");

                            return i !== 0 ? (
                                <tr
                                    key={reversedIndex}
                                    className="border-t border-slate-600/20 hover:bg-slate-700/30 transition-colors"
                                >
                                    <td className="px-4 py-2 text-slate-300">{i}</td>
                                    <td className={`px-4 py-2 text-center ${myColor}`}>{myVal}</td>
                                    <td className="px-4 py-2 text-center text-slate-400">{diff}</td>
                                    <td className={`px-4 py-2 text-center ${oppColor}`}>{oppVal}</td>
                                </tr>
                            ) : null;
                        })}
                </tbody>
            </table>
        );
    };

    const renderStandardTable = () => (
        <table className="w-full text-white text-sm">
            <thead className="sticky top-0 z-10 bg-gradient-to-r from-slate-800/60 to-slate-700/60 border-b border-slate-600/30 backdrop-blur-sm">
                <tr>
                    <th className="px-4 py-3 text-left font-semibold text-slate-200">Runda</th>
                    {standardColumns.map((col) => (
                        <th key={col.label} className={`px-4 py-3 text-center font-semibold ${col.textColor}`}>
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
                            <tr
                                key={roundNum}
                                className="border-t border-slate-600/20 hover:bg-slate-700/30 transition-colors"
                            >
                                <td className="px-4 py-2 text-slate-300">{roundNum}</td>
                                {standardColumns.map((col) => {
                                    const val = col.scores[reversedIndex] ?? 0;
                                    const prev = col.scores[reversedIndex + 1];
                                    const color = getTrendColor(val, prev, col.textColor);
                                    return (
                                        <td key={col.label} className={`px-4 py-2 text-center ${color}`}>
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
        <div className="w-full backdrop-blur-md">
            <div className="rounded-2xl bg-slate-900/40 border border-slate-600/30 overflow-hidden">
                <div className="max-h-96 overflow-y-auto">
                    {isSiadanyMode ? renderSiadanyTable() : renderStandardTable()}
                </div>

                {showChart && (
                    <div className="border-t border-slate-600/30 p-4 bg-slate-800/20 backdrop-blur-sm">
                        <Chart type="line" data={chartData} options={chartOptions} height={160} />
                    </div>
                )}
            </div>
        </div>
    );
};

export default ScoreTable;
