import { useEffect, useRef, useState } from "react";
import { ChartManager } from "../utils/ChartManager";
import { getKlines } from "../utils/httpClient";
import { KLine } from "../utils/types";
import { SignalingManager } from "../utils/SignalingManager";
import { UTCTimestamp } from "lightweight-charts";

// Define available timeframes for Backpack Exchange
const TIMEFRAMES = [
    { label: "1m", value: "1m", duration: 1000 * 60 * 60 * 24 }, // 24 hours for 1m
    { label: "5m", value: "5m", duration: 1000 * 60 * 60 * 24 * 3 }, // 3 days for 5m
    { label: "15m", value: "15m", duration: 1000 * 60 * 60 * 24 * 7 }, // 7 days for 15m
    { label: "1h", value: "1h", duration: 1000 * 60 * 60 * 24 * 30 }, // 30 days for 1h
    { label: "4h", value: "4h", duration: 1000 * 60 * 60 * 24 * 90 }, // 90 days for 4h
    { label: "1d", value: "1d", duration: 1000 * 60 * 60 * 24 * 365 }, // 1 year for 1d
];

export function TradeView({ market }: { market: string }) {
    const chartRef = useRef<HTMLDivElement>(null);
    const chartManagerRef = useRef<ChartManager>();
    const binanceWsRef = useRef<WebSocket>();
    const [selectedTimeframe, setSelectedTimeframe] = useState(TIMEFRAMES[0]); // Default to 1m

    useEffect(() => {
        // Initialize SignalingManager singleton early to establish WebSocket connection
        console.log("🚀 Initializing SignalingManager singleton for TradeView");
        SignalingManager.getInstance();

        const init = async () => {
            let klineData: KLine[] = [];
            try {
                klineData = await getKlines(
                    market,
                    selectedTimeframe.value,
                    Math.floor(
                        (new Date().getTime() - selectedTimeframe.duration) /
                            1000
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

                // Use SignalingManager for Backpack data + Direct Binance WebSocket for reliable kline data
                console.log(
                    `🎯 Setting up dual kline data sources for ${market} - ${selectedTimeframe.value}`
                );

                const signalingManager = SignalingManager.getInstance();
                console.log("📡 SignalingManager singleton instance obtained");

                // Register with SignalingManager for Backpack kline data (if available)
                signalingManager.registerCallback(
                    "kline",
                    (data: {
                        time: UTCTimestamp;
                        open: number;
                        high: number;
                        low: number;
                        close: number;
                    }) => {
                        console.log(
                            "🚀 TradeView received kline data from Backpack SignalingManager:",
                            data
                        );
                        const formattedData = {
                            ...data,
                            time:
                                typeof data.time === "number"
                                    ? (data.time as UTCTimestamp)
                                    : ((parseFloat(data.time as any) ||
                                          Date.now() / 1000) as UTCTimestamp),
                        };
                        console.log(
                            "📊 Formatted Backpack data for chart update:",
                            formattedData
                        );
                        chartManagerRef.current?.update(formattedData);
                    },
                    `KLINE-${market}-${selectedTimeframe.value}`
                );

                // Send Backpack subscription
                console.log(
                    `📤 Sending Backpack kline subscription for ${market} - ${selectedTimeframe.value}`
                );
                signalingManager.sendMessage({
                    method: "SUBSCRIBE",
                    params: [`kline.${selectedTimeframe.value}.${market}`],
                });

                // FALLBACK: Direct Binance WebSocket for reliable real-time kline data
                const binanceSymbol = market.includes("_")
                    ? market.replace("_", "").toLowerCase()
                    : market.toLowerCase();
                const binanceWsUrl = `wss://stream.binance.com:9443/ws/${binanceSymbol}@kline_${selectedTimeframe.value}`;

                console.log(
                    `🔄 Creating fallback Binance WebSocket: ${binanceWsUrl}`
                );
                const binanceWs = new WebSocket(binanceWsUrl);

                binanceWs.onopen = () => {
                    console.log(
                        `✅ Binance WebSocket connected for ${binanceSymbol}@kline_${selectedTimeframe.value}`
                    );
                };

                binanceWs.onmessage = (event) => {
                    const message = JSON.parse(event.data);

                    if (message.e === "kline" && message.k) {
                        const k = message.k;
                        const binanceKlineData = {
                            time: Math.floor(k.t / 1000) as UTCTimestamp,
                            open: parseFloat(k.o),
                            high: parseFloat(k.h),
                            low: parseFloat(k.l),
                            close: parseFloat(k.c),
                        };
                        console.log(
                            `💎 Binance kline data received:`,
                            binanceKlineData
                        );
                        chartManagerRef.current?.update(binanceKlineData);
                    }
                };

                binanceWs.onerror = (error) => {
                    console.error("❌ Binance WebSocket error:", error);
                };

                binanceWs.onclose = () => {
                    console.log("🔌 Binance WebSocket closed");
                };

                // Store the WebSocket reference for cleanup
                binanceWsRef.current = binanceWs;
            }
        };
        init();

        return () => {
            // Clean up SignalingManager callbacks
            SignalingManager.getInstance().deRegisterCallback(
                "kline",
                `KLINE-${market}-${selectedTimeframe.value}`
            );
            SignalingManager.getInstance().sendMessage({
                method: "UNSUBSCRIBE",
                params: [`kline.${selectedTimeframe.value}.${market}`],
            });

            // Clean up Binance WebSocket
            if (binanceWsRef.current) {
                console.log("🔌 Closing Binance WebSocket connection");
                binanceWsRef.current.close();
                binanceWsRef.current = undefined;
            }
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
