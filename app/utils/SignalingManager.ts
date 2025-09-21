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
        }
        return this.instance;
    }

    init() {
        this.ws.onopen = () => {
            console.log("WebSocket connected successfully");
            this.initialized = true;
            this.bufferedMessages.forEach((message) => {
                console.log("Sending buffered message:", message);
                this.ws.send(JSON.stringify(message));
            });
            this.bufferedMessages = [];
        };

        this.ws.onerror = (error) => {
            console.error("WebSocket error:", error);
        };

        this.ws.onclose = (event) => {
            console.log("WebSocket closed:", event.code, event.reason);
        };

        this.ws.onmessage = (event) => {
            const message = JSON.parse(event.data);
            console.log("Raw WebSocket message:", message);

            // Handle Backpack Exchange WebSocket message format
            if (!message.data || !message.data.e) {
                console.log("Message doesn't have expected structure");
                return;
            }
            const type = message.data.e;
            console.log("Message type:", type);

            if (this.callbacks[type]) {
                this.callbacks[type].forEach(({ callback }) => {
                    if (type === "ticker") {
                        const newTicker: Partial<Ticker> = {
                            lastPrice: message.data.c,
                            high: message.data.h,
                            low: message.data.l,
                            volume: message.data.v,
                            quoteVolume: message.data.V,
                            symbol: message.data.s,
                        };
                        callback(newTicker);
                    }
                    if (type === "depth") {
                        const updatedBids = message.data.b;
                        const updatedAsks = message.data.a;
                        callback({ bids: updatedBids, asks: updatedAsks });
                    }
                    if (type === "kline") {
                        const kline = message.data.k;
                        console.log("Processing kline data:", kline);
                        if (
                            kline &&
                            typeof kline === "object" &&
                            kline.t &&
                            kline.o &&
                            kline.h &&
                            kline.l &&
                            kline.c
                        ) {
                            console.log("Calling kline callback with data:", {
                                time: kline.t / 1000,
                                open: parseFloat(kline.o),
                                high: parseFloat(kline.h),
                                low: parseFloat(kline.l),
                                close: parseFloat(kline.c),
                            });
                            callback({
                                time: kline.t / 1000,
                                open: parseFloat(kline.o),
                                high: parseFloat(kline.h),
                                low: parseFloat(kline.l),
                                close: parseFloat(kline.c),
                            });
                        } else {
                            console.log("Invalid kline data structure:", kline);
                        }
                    }
                });
            }
        };
    }

    sendMessage(message: any) {
        const messageToSend = {
            ...message,
            id: this.id++,
        };
        console.log("Sending WebSocket message:", messageToSend);
        if (!this.initialized) {
            console.log("WebSocket not initialized, buffering message");
            this.bufferedMessages.push(messageToSend);
            return;
        }
        this.ws.send(JSON.stringify(messageToSend));
    }

    async registerCallback(type: string, callback: any, id: string) {
        this.callbacks[type] = this.callbacks[type] || [];
        this.callbacks[type].push({ callback, id });
        // "ticker" => callback
    }

    async deRegisterCallback(type: string, id: string) {
        if (this.callbacks[type]) {
            const index = this.callbacks[type].findIndex(
                (callback: { id: string }) => callback.id === id
            );
            if (index !== -1) {
                this.callbacks[type].splice(index, 1);
            }
        }
    }
}
