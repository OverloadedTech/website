// prices come straight from Kraken's public feed, it needs no key and no account. what it calls
// AAPLx is a token backed by an Apple share, so the price is close to the real one, not identical

const FEED = "wss://ws.kraken.com/v2";

export interface Quote {
  last: number;
  bid: number;
  ask: number;
  high: number;
  low: number;
  change: number;
  change_pct: number;
}

export interface Candle {
  begin: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Status = "connecting" | "live" | "offline";
export type Interval = 1 | 5 | 15 | 30 | 60 | 240 | 1440 | 10080;

interface Handlers {
  quote(symbol: string, quote: Quote): void;
  candles(symbol: string, interval: Interval, list: Candle[], fresh: boolean): void;
  refused(symbol: string): void;
  status(status: Status): void;
}

export function openMarket(on: Handlers) {
  let socket: WebSocket | undefined;
  let over = false;
  let tries = 0;
  let retry = 0;
  let chart: { symbol: string; interval: Interval } | undefined;
  const symbols = new Set<string>();

  const send = (method: string, params?: object) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ method, params }));
  };
  const ticker = (method: string, list: string[]) =>
    send(method, { channel: "ticker", symbol: list, event_trigger: "bbo" });
  const ohlc = (method: string, c: { symbol: string; interval: Interval }) =>
    send(method, { channel: "ohlc", symbol: [c.symbol], interval: c.interval });

  function heard(message: any) {
    if (message.channel === "ticker") {
      for (const q of message.data) on.quote(q.symbol, q);
    } else if (message.channel === "ohlc") {
      const bySymbol = new Map<string, Candle[]>();
      for (const c of message.data) {
        // an update for the chart you just left
        if (c.symbol !== chart?.symbol || c.interval !== chart?.interval) continue;
        const list = bySymbol.get(c.symbol) ?? [];
        list.push({ ...c, begin: Date.parse(c.interval_begin) });
        bySymbol.set(c.symbol, list);
      }
      for (const [symbol, list] of bySymbol)
        on.candles(symbol, chart!.interval, list, message.type === "snapshot");
    } else if (message.method === "subscribe" && message.success === false) {
      if (message.symbol && !/already subscribed/i.test(message.error)) on.refused(message.symbol);
    }
  }

  function connect() {
    on.status("connecting");
    socket = new WebSocket(FEED);
    socket.onopen = () => {
      tries = 0;
      on.status("live");
      if (symbols.size) ticker("subscribe", [...symbols]);
      if (chart) ohlc("subscribe", chart);
    };
    socket.onmessage = (e) => heard(JSON.parse(e.data));
    socket.onclose = () => {
      if (over) return;
      on.status("offline");
      retry = window.setTimeout(connect, Math.min(30, 2 ** tries++ + 1) * 1000);
    };
  }

  // it hangs up after a minute of silence
  const ping = setInterval(() => send("ping"), 30_000);

  return {
    connect,
    watch(list: string[]) {
      const added = list.filter((s) => !symbols.has(s));
      added.forEach((s) => symbols.add(s));
      if (added.length) ticker("subscribe", added);
    },
    drop(symbol: string) {
      if (symbols.delete(symbol)) ticker("unsubscribe", [symbol]);
    },
    show(symbol: string, interval: Interval) {
      if (chart?.symbol === symbol && chart.interval === interval) return;
      if (chart) ohlc("unsubscribe", chart);
      chart = { symbol, interval };
      ohlc("subscribe", chart);
    },
    close() {
      over = true;
      clearTimeout(retry);
      clearInterval(ping);
      socket?.close();
    },
  };
}
