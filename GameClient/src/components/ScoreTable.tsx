import { Chart } from "react-chartjs-2";
import type { UpdateContext } from "../pages/Models";
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    PointElement,
    LineElement,
    Tooltip,
    Legend,
} from "chart.js";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

type Props = {
    gameUserCtx: UpdateContext["userCtx"] | null;
};

const ScoreTable: React.FC<Props> = ({ gameUserCtx }) => {
    const myScoreRaw = gameUserCtx?.myTeamScore || [];
    const oppScoreRaw = gameUserCtx?.opponentScore || [];
    const rounds = Math.min(myScoreRaw.length, oppScoreRaw.length);
    const dataPoints = Math.max(0, rounds - 1);
    const labels = Array.from({ length: dataPoints }).map((_, i) => i + 1);
    const myScores = myScoreRaw.slice(0, rounds).reverse().slice(1);
    const oppScores = oppScoreRaw.slice(0, rounds).reverse().slice(1);

    const data = {
        labels,
        datasets: [
            {
                label: "MY",
                data: myScores,
                borderColor: "#38bdf8",
                backgroundColor: "rgba(56,189,248,0.2)",
                tension: 0.3,
                pointBackgroundColor: "#38bdf8",
                pointBorderColor: "#0ea5e9",
            },
            {
                label: "WY",
                data: oppScores,
                borderColor: "#f472b6",
                backgroundColor: "rgba(244,114,182,0.2)",
                tension: 0.3,
                pointBackgroundColor: "#f472b6",
                pointBorderColor: "#be185d",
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
                },
            },
            tooltip: {
                enabled: true,
                backgroundColor: "#222",
                titleColor: "#fff",
                bodyColor: "#fff",
            },
        },
        scales: {
            x: {
                title: { display: true, text: "Runda", color: "#fff" },
                ticks: { color: "#fff" },
                grid: { color: "#334155" },
            },
            y: {
                title: { display: true, text: "Punkty", color: "#fff" },
                ticks: { color: "#fff" },
                grid: { color: "#334155" },
                beginAtZero: true,
            },
        },
    };
    return (
        <div className="w-full max-h-96 overflow-y-auto rounded-lg">
            <table className="mb-3 w-full text-white text-base border border-gray-700 min-w-[480px]">
                   <thead className="sticky top-0 z-10">
                    <tr className="bg-blue-800 text-white">
                        <th className="px-4 py-2 border border-gray-700">Runda</th>
                        <th className="px-4 py-2 border border-gray-700">My</th>
                        <th className="px-4 py-2 border border-gray-700">Różnica</th>
                        <th className="px-4 py-2 border border-gray-700">Wy</th>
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
                                    ? "text-white"
                                    : myVal > prevMy
                                        ? "text-green-400"
                                        : myVal < prevMy
                                            ? "text-red-400"
                                            : "text-white";

                            const oppColor =
                                prevOpp === undefined
                                    ? "text-white"
                                    : oppVal > prevOpp
                                        ? "text-green-400"
                                        : oppVal < prevOpp
                                            ? "text-red-400"
                                            : "text-white";

                            return (
                                i !== 0 ? (
                                    <tr key={reversedIndex} className="odd:bg-gray-800 even:bg-gray-700 hover:bg-blue-900 transition-all">
                                        <td className="px-4 py-2 border border-gray-700 text-center">{i}</td>
                                        <td className={`px-4 py-2 border border-gray-700 text-center ${myColor}`}>{myVal}</td>
                                        <td className={`px-4 py-2 border border-gray-700 text-center`}>{diff}</td>
                                        <td className={`px-4 py-2 border border-gray-700 text-center ${oppColor}`}>{oppVal}</td>
                                    </tr>
                                ) : null
                            );
                        })}
                </tbody>
            </table>
            {(myScores.length > 1 && oppScores.length > 1) && (
                <div className="bg-gray-900 rounded-lg p-4 border border-gray-700">
                    <Chart type="line" data={data} options={options} height={160} />
                </div>
            )}
        </div>
    )
};

export default ScoreTable;