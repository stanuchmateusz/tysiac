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

const ScoreTable: React.FC<Props> = ({ gameUserCtx, gameMode }) => {
    const myScoreRaw = gameUserCtx?.myTeamScore || [];
    const oppScoreRaw = gameUserCtx?.opponentScore || [];
    const rounds = Math.min(myScoreRaw.length, oppScoreRaw.length);
    const dataPoints = Math.max(0, rounds - 1);
    const labels = Array.from({ length: dataPoints }).map((_, i) => i + 1);
    const myScores = myScoreRaw.slice(0, rounds).reverse().slice(1);
    const oppScores = oppScoreRaw.slice(0, rounds).reverse().slice(1);

    const isSiadanyMode = gameMode === 0;
    const myLabel = isSiadanyMode ? "Nasza drużyna" : gameUserCtx?.me?.nickname || "Ja";
    const oppLabel = isSiadanyMode ? "Przeciwnicy" : "Pozostali";

    const data = {
        labels,
        datasets: [
            {
                label: myLabel,
                data: myScores,
                borderColor: isSiadanyMode ? "#38bdf8" : "#06b6d4",
                backgroundColor: isSiadanyMode ? "rgba(56,189,248,0.2)" : "rgba(6,182,212,0.2)",
                tension: 0.3,
                pointBackgroundColor: isSiadanyMode ? "#38bdf8" : "#06b6d4",
                pointBorderColor: isSiadanyMode ? "#0ea5e9" : "#0891b2",
                fill: true,
            },
            {
                label: oppLabel,
                data: oppScores,
                borderColor: isSiadanyMode ? "#f472b6" : "#f97316",
                backgroundColor: isSiadanyMode ? "rgba(244,114,182,0.2)" : "rgba(249,115,22,0.2)",
                tension: 0.3,
                pointBackgroundColor: isSiadanyMode ? "#f472b6" : "#f97316",
                pointBorderColor: isSiadanyMode ? "#be185d" : "#c2410c",
                fill: true,
            },
        ],
    };

    const options = {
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

    return (
        <div className="w-full backdrop-blur-md">
            <div className="rounded-2xl bg-slate-900/40 border border-slate-600/30 overflow-hidden">
                <div className="max-h-96 overflow-y-auto">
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

                                    const myColor =
                                        prevMy === undefined
                                            ? "text-cyan-200"
                                            : myVal > prevMy
                                                ? "text-emerald-400 font-semibold"
                                                : myVal < prevMy
                                                    ? "text-red-400 font-semibold"
                                                    : "text-cyan-200";

                                    const oppColor =
                                        prevOpp === undefined
                                            ? "text-orange-200"
                                            : oppVal > prevOpp
                                                ? "text-emerald-400 font-semibold"
                                                : oppVal < prevOpp
                                                    ? "text-red-400 font-semibold"
                                                    : "text-orange-200";

                                    return (
                                        i !== 0 ? (
                                            <tr
                                                key={reversedIndex}
                                                className="border-t border-slate-600/20 hover:bg-slate-700/30 transition-colors"
                                            >
                                                <td className="px-4 py-2 text-slate-300">{i}</td>
                                                <td className={`px-4 py-2 text-center ${myColor}`}>{myVal}</td>
                                                <td className="px-4 py-2 text-center text-slate-400">{diff}</td>
                                                <td className={`px-4 py-2 text-center ${oppColor}`}>{oppVal}</td>
                                            </tr>
                                        ) : null
                                    );
                                })}
                        </tbody>
                    </table>
                </div>

                {(myScores.length > 1 && oppScores.length > 1) && (
                    <div className="border-t border-slate-600/30 p-4 bg-slate-800/20 backdrop-blur-sm">
                        <Chart type="line" data={data} options={options} height={160} />
                    </div>
                )}
            </div>
        </div>
    );
};

export default ScoreTable;