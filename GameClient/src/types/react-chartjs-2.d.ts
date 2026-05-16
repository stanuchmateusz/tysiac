declare module "react-chartjs-2" {
    import type { ComponentType } from "react";
    import type {
        ChartData,
        ChartOptions,
        ChartType,
        DefaultDataPoint,
    } from "chart.js";

    export type ChartProps<
        TType extends ChartType = ChartType,
        TData = DefaultDataPoint<TType>,
        TLabel = unknown
    > = {
        type?: TType;
        data: ChartData<TType, TData, TLabel>;
        options?: ChartOptions<TType>;
        plugins?: unknown[];
        width?: number;
        height?: number;
        [key: string]: unknown;
    };

    export const Chart: ComponentType<ChartProps>;
    export const Line: ComponentType<ChartProps<"line">>;
    export const Bar: ComponentType<ChartProps<"bar">>;
    export const Radar: ComponentType<ChartProps<"radar">>;
    export const Doughnut: ComponentType<ChartProps<"doughnut">>;
    export const PolarArea: ComponentType<ChartProps<"polarArea">>;
    export const Bubble: ComponentType<ChartProps<"bubble">>;
    export const Pie: ComponentType<ChartProps<"pie">>;
    export const Scatter: ComponentType<ChartProps<"scatter">>;

    export const getDatasetAtEvent: (...args: unknown[]) => unknown;
    export const getElementAtEvent: (...args: unknown[]) => unknown;
    export const getElementsAtEvent: (...args: unknown[]) => unknown;
}
