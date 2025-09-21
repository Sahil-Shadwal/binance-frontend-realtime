import { useEffect, useRef, useState } from "react";
import { ChartManager } from "../utils/ChartManager";
import { getKlines } from "../utils/httpClient";
import { KLine } from "../utils/types";
import { SignalingManager } from "../utils/SignalingManager";
import { UTCTimestamp } from "lightweight-charts";

// Define available timeframes
const TIMEFRAMES = [
    { label: "1m", value: "1m", binance: "1m", duration: 1000 * 60 * 60 * 24 }, // 24 hours for 1m
    { label: "5m", value: "5m", binance: "5m", duration: 1000 * 60 * 60 * 24 * 3 }, // 3 days for 5m
    { label: "15m", value: "15m", binance: "15m", duration: 1000 * 60 * 60 * 24 * 7 }, // 7 days for 15m
    { label: "1h", value: "1h", binance: "1h", duration: 1000 * 60 * 60 * 24 * 30 }, // 30 days for 1h
    { label: "4h", value: "4h", binance: "4h", duration: 1000 * 60 * 60 * 24 * 90 }, // 90 days for 4h
    { label: "1d", value: "1d", binance: "1d", duration: 1000 * 60 * 60 * 24 * 365 }, // 1 year for 1d
];

export function TradeView({ market }: { market: string }) {
    const chartRef = useRef<HTMLDivElement>(null);
    const chartManagerRef = useRef<ChartManager>(null);
    const [selectedTimeframe, setSelectedTimeframe] = useState(TIMEFRAMES[0]); // Default to 1m

    useEffect(() => {
        const init = async () => {
            let klineData: KLine[] = [];
            try {
                klineData = await getKlines(
                    market,
                    selectedTimeframe.value,
                    Math.floor(
                        (new Date().getTime() - selectedTimeframe.duration) / 1000
                    ),
                    Math.floor(new Date().getTime() / 1000)
                );
            } catch (e) {
                console.error("Error fetching kline data:", e);
            }

            if (chartRef.current) {
                if (chartManagerRef.current) {
                    chartManagerRef.current.destroy();
                }

                const chartManager = new ChartManager(
                    chartRef.current,
                    [
                        ...klineData?.map((x) => ({
                            close: parseFloat(x.close),
                            high: parseFloat(x.high),
                            low: parseFloat(x.low),
                            open: parseFloat(x.open),
                            timestamp: new Date(x.end),
                        })),
                    ].sort((x, y) => (x.timestamp < y.timestamp ? -1 : 1)) ||
                        [],
                    {
                        background: "#0e0f14",
                        color: "white",
                    }
                );
                //@ts-ignore
                chartManagerRef.current = chartManager;

                // Use Binance WebSocket for real-time kline data
                const binanceSymbol = market.includes("_")
                    ? market.replace("_", "").toLowerCase()
                    : market.toLowerCase();
                const wsUrl = `wss://stream.binance.com:9443/ws/${binanceSymbol}@kline_${selectedTimeframe.binance}`;

                console.log("Connecting to Binance WebSocket:", wsUrl);
                const klineWs = new WebSocket(wsUrl);

                klineWs.onopen = () => {
                    console.log(
                        "Binance kline WebSocket connected for",
                        binanceSymbol
                    );
                };

                klineWs.onmessage = (event) => {
                    const message = JSON.parse(event.data);
                    console.log("Binance kline message:", message);

                    if (message.e === "kline" && message.k) {
                        const k = message.k;
                        const candleData = {
                            time: (k.t / 1000) as UTCTimestamp,
                            open: parseFloat(k.o),
                            high: parseFloat(k.h),
                            low: parseFloat(k.l),
                            close: parseFloat(k.c),
                        };
                        console.log(
                            "Updating chart with Binance data:",
                            candleData
                        );
                        chartManagerRef.current?.update(candleData);
                    }
                };

                klineWs.onerror = (error) => {
                    console.error("Binance WebSocket error:", error);
                };

                klineWs.onclose = (event) => {
                    console.log(
                        "Binance WebSocket closed:",
                        event.code,
                        event.reason
                    );
                };

                // Store WebSocket reference for cleanup
                (chartManager as any).binanceWs = klineWs;

                // Keep the original SignalingManager for other data (depth, ticker)
                SignalingManager.getInstance().registerCallback(
                    "kline",
                    (data: {
                        time: UTCTimestamp;
                        open: number;
                        high: number;
                        low: number;
                        close: number;
                    }) => {
                        console.log(
                            "TradeView received kline data from SignalingManager:",
                            data
                        );
                        chartManagerRef.current?.update(data);
                    },
                    `KLINE-${market}`
                );

                SignalingManager.getInstance().sendMessage({
                    method: "SUBSCRIBE",
                    params: [`kline.${selectedTimeframe.value}.${market}`],
                });
            }
        };
        init();

        return () => {
            // Close Binance WebSocket connection
            if (
                chartManagerRef.current &&
                (chartManagerRef.current as any).binanceWs
            ) {
                (chartManagerRef.current as any).binanceWs.close();
                console.log("Closed Binance WebSocket connection");
            }

            // Clean up SignalingManager callbacks
            SignalingManager.getInstance().deRegisterCallback(
                "kline",
                `KLINE-${market}`
            );
            SignalingManager.getInstance().sendMessage({
                method: "UNSUBSCRIBE",
                params: [`kline.${selectedTimeframe.value}.${market}`],
            });
        };
    }, [market, selectedTimeframe]);

    useEffect(() => {
        const handleResize = () => {
            if (chartManagerRef.current && chartRef.current) {
                chartManagerRef.current.resize(
                    chartRef.current.offsetWidth,
                    chartRef.current.offsetHeight
                );
            }
        };

        window.addEventListener("resize", handleResize);

        return () => {
            window.removeEventListener("resize", handleResize);
        };
    }, []);

    return (
        <>
            {/* Timeframe Selector */}
            <div className="flex items-center gap-1 p-2 bg-[#0e0f14] border-b border-slate-800">
                <span className="text-slate-400 text-sm mr-2">Timeframe:</span>
                {TIMEFRAMES.map((timeframe) => (
                    <button
                        key={timeframe.value}
                        onClick={() => setSelectedTimeframe(timeframe)}
                        className={`px-3 py-1 text-sm rounded transition-colors ${
                            selectedTimeframe.value === timeframe.value
                                ? "bg-blue-600 text-white"
                                : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                        }`}
                    >
                        {timeframe.label}
                    </button>
                ))}
            </div>
            
            {/* Chart Container */}
            <div
                ref={chartRef}
                style={{ height: "520px", width: "100%", marginTop: 0 }}
            ></div>
        </>
    );
}
