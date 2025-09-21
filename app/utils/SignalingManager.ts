import { Ticker } from "./types";

export const BASE_URL = "wss://ws.backpack.exchange/";

export class SignalingManager {
    private ws: WebSocket;
    private static instance: SignalingManager;
    private bufferedMessages: any[] = [];
    private callbacks: { [key: string]: { callback: any; id: string }[] } = {};
    private id: number;
    private initialized: boolean = false;

    private constructor() {
        this.ws = new WebSocket(BASE_URL);
        this.bufferedMessages = [];
        this.id = 1;
        this.init();
    }

    public static getInstance() {
        if (!this.instance) {
            this.instance = new SignalingManager();
            console.log("Created new SignalingManager singleton instance");
        } else {
            console.log("Using existing SignalingManager singleton instance");
        }
        return this.instance;
    }

    init() {
        this.ws.onopen = () => {
            console.log("✅ Backpack WebSocket connected successfully");
            this.initialized = true;
            this.bufferedMessages.forEach((message) => {
                console.log("📤 Sending buffered message:", message);
                this.ws.send(JSON.stringify(message));
            });
            this.bufferedMessages = [];
            console.log(
                `📊 WebSocket ready to receive data. Registered callbacks:`,
                Object.keys(this.callbacks)
            );
        };

        this.ws.onerror = (error) => {
            console.error("WebSocket error:", error);
        };

        this.ws.onclose = (event) => {
            console.log(
                "❌ Backpack WebSocket closed:",
                event.code,
                event.reason
            );
            this.initialized = false;
            // Attempt to reconnect after 3 seconds
            setTimeout(() => {
                console.log("🔄 Attempting to reconnect WebSocket...");
                this.ws = new WebSocket(BASE_URL);
                this.init();
            }, 3000);
        };

        this.ws.onmessage = (event) => {
            const message = JSON.parse(event.data);
            console.log("📨 Raw WebSocket message received:", message);

            // Handle Backpack Exchange WebSocket message format
            if (!message.data || !message.data.e) {
                console.log(
                    "⚠️ Message doesn't have expected Backpack structure:",
                    message
                );
                return;
            }
            const type = message.data.e;
            console.log(
                "📍 Message type:",
                type,
                "| Available callbacks:",
                Object.keys(this.callbacks)
            );

            if (this.callbacks[type]) {
                console.log(
                    `🎯 Found ${this.callbacks[type].length} callbacks for type: ${type}`
                );
                this.callbacks[type].forEach(({ callback, id }) => {
                    console.log(`🔔 Triggering callback for ID: ${id}`);

                    if (type === "ticker") {
                        const newTicker: Partial<Ticker> = {
                            lastPrice: message.data.c,
                            high: message.data.h,
                            low: message.data.l,
                            volume: message.data.v,
                            quoteVolume: message.data.V,
                            symbol: message.data.s,
                        };
                        console.log("📈 Sending ticker data:", newTicker);
                        callback(newTicker);
                    }
                    if (type === "depth") {
                        const updatedBids = message.data.b;
                        const updatedAsks = message.data.a;
                        console.log(
                            "📊 Sending depth data - Bids:",
                            updatedBids?.length,
                            "Asks:",
                            updatedAsks?.length
                        );
                        callback({ bids: updatedBids, asks: updatedAsks });
                    }
                    if (type === "kline") {
                        const kline = message.data.k;
                        console.log(
                            "📈 Processing kline data for callback:",
                            id,
                            "Data:",
                            kline
                        );
                        if (
                            kline &&
                            typeof kline === "object" &&
                            kline.t &&
                            kline.o &&
                            kline.h &&
                            kline.l &&
                            kline.c
                        ) {
                            const klineData = {
                                time: Math.floor(Number(kline.t) / 1000), // Ensure proper timestamp conversion
                                open: parseFloat(kline.o),
                                high: parseFloat(kline.h),
                                low: parseFloat(kline.l),
                                close: parseFloat(kline.c),
                            };
                            console.log(
                                "🚀 Calling kline callback with data:",
                                klineData
                            );
                            callback(klineData);
                        } else {
                            console.log(
                                "❌ Invalid kline data structure:",
                                kline
                            );
                        }
                    }
                });
            } else {
                console.log(
                    `❌ No callbacks registered for message type: ${type}`
                );
            }
        };
    }

    sendMessage(message: any) {
        const messageToSend = {
            ...message,
            id: this.id++,
        };
        console.log("📤 Sending WebSocket message:", messageToSend);
        if (!this.initialized) {
            console.log("⏳ WebSocket not initialized, buffering message");
            this.bufferedMessages.push(messageToSend);
            return;
        }
        this.ws.send(JSON.stringify(messageToSend));
    }

    async registerCallback(type: string, callback: any, id: string) {
        this.callbacks[type] = this.callbacks[type] || [];
        this.callbacks[type].push({ callback, id });
        console.log(`✅ Registered callback for type: ${type}, id: ${id}`);
        console.log(
            `📊 Total callbacks for ${type}:`,
            this.callbacks[type].length
        );
    }

    async deRegisterCallback(type: string, id: string) {
        if (this.callbacks[type]) {
            const index = this.callbacks[type].findIndex(
                (callback: { id: string }) => callback.id === id
            );
            if (index !== -1) {
                this.callbacks[type].splice(index, 1);
                console.log(
                    `❌ Deregistered callback for type: ${type}, id: ${id}`
                );
                console.log(
                    `📊 Remaining callbacks for ${type}:`,
                    this.callbacks[type].length
                );
            } else {
                console.log(
                    `⚠️ Callback not found for type: ${type}, id: ${id}`
                );
            }
        } else {
            console.log(`⚠️ No callbacks registered for type: ${type}`);
        }
    }
}
