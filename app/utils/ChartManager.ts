import {
    ColorType,
    createChart as createLightWeightChart,
    CrosshairMode,
    ISeriesApi,
    UTCTimestamp,
} from "lightweight-charts";

export class ChartManager {
    private candleSeries: ISeriesApi<"Candlestick">;
    private chart: any;

    constructor(
        ref: any,
        initialData: any[],
        layout: { background: string; color: string }
    ) {
        const chart = createLightWeightChart(ref, {
            autoSize: true,
            overlayPriceScales: {
                ticksVisible: true,
                borderVisible: true,
            },
            crosshair: {
                mode: CrosshairMode.Normal,
            },
            rightPriceScale: {
                visible: true,
                ticksVisible: true,
                entireTextOnly: true,
            },
            grid: {
                horzLines: {
                    visible: false,
                },
                vertLines: {
                    visible: false,
                },
            },
            layout: {
                background: {
                    type: ColorType.Solid,
                    color: layout.background,
                },
                textColor: "white",
            },
        });
        this.chart = chart;
        this.candleSeries = chart.addCandlestickSeries();

        this.candleSeries.setData(
            initialData.map((data) => ({
                ...data,
                time: (data.timestamp / 1000) as UTCTimestamp,
            }))
        );
    }
    public update(updatedPrice: {
        time: UTCTimestamp;
        open: number;
        high: number;
        low: number;
        close: number;
    }) {
        console.log("ChartManager.update called with:", updatedPrice);

        // Validate timestamp
        const timestamp =
            typeof updatedPrice.time === "number"
                ? updatedPrice.time
                : Math.floor(Date.now() / 1000);

        const formattedUpdate = {
            ...updatedPrice,
            time: timestamp as UTCTimestamp,
        };

        console.log("Formatted update:", formattedUpdate);

        try {
            this.candleSeries.update(formattedUpdate);
        } catch (error) {
            console.error("Error updating candlestick series:", error);
            console.log("Attempted update data:", formattedUpdate);
        }
    }

    public resize(width: number, height: number) {
        this.chart.resize(width, height);
    }

    public destroy() {
        this.chart.remove();
    }
}
