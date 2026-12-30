import { useEffect, useReducer, useRef, useState } from "preact/hooks";
import { get, set, useOs } from "../state";
import { drawChart, KINDS, STUDIES, type Kind, type Study } from "./chart";
import { openMarket, type Candle, type Interval, type Quote, type Status } from "./market";
import { readNews, type News } from "./news";
import { readWsb, type Wsb } from "./wsb";

interface Item {
  code: string;
  symbol: string;
  name: string;
}

const stock = (code: string, name: string): Item => ({ code, symbol: `${code}x/USD`, name });
const coin = (code: string, name: string): Item => ({ code, symbol: `${code}/USD`, name });

const START = [
  stock("SPY", "S&P 500"),
  stock("QQQ", "Nasdaq 100"),
  stock("GLD", "Gold"),
  stock("NVDA", "Nvidia"),
  stock("AAPL", "Apple"),
  stock("MSFT", "Microsoft"),
  stock("GOOGL", "Alphabet"),
  stock("AMZN", "Amazon"),
  stock("META", "Meta"),
  stock("TSLA", "Tesla"),
  stock("TSM", "TSMC"),
  stock("AVGO", "Broadcom"),
  stock("HOOD", "Robinhood"),
  coin("BTC", "Bitcoin"),
  coin("ETH", "Ethereum"),
  coin("EUR", "Euro"),
];

const INTERVALS: [string, Interval][] = [
  ["1m", 1],
  ["5m", 5],
  ["15m", 15],
  ["30m", 30],
  ["1h", 60],
  ["4h", 240],
  ["1d", 1440],
  ["1w", 10080],
];

const HELP = [
  "a ticker shows it (nvda, or $line if it's also a command), a number opens that headline (3)",
  "buy 2, buy 2 tsla, sell 1, sell all, reset",
  `the chart: ${[...INTERVALS.map(([name]) => name), ...KINDS].join(" ")}`,
  `on and off: ${STUDIES.join(" ")}`,
  "wsb shows what they talk about the most, wsb 2 the second",
].join(". ");

const money = (n: number, digits = 2) =>
  n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const price = (n: number) => money(n, n >= 10_000 ? 0 : n < 10 ? 4 : 2);
const signed = (n: number, digits = 2) => (n < 0 ? "-" : "+") + money(Math.abs(n), digits);
const tone = (n: number) => (n > 0 ? "up" : n < 0 ? "down" : "");
const amount = (n: number) => String(Number(n.toFixed(4)));

function ago(at: number) {
  const m = Math.max(0, Math.round((Date.now() - at) / 60_000));
  if (!Number.isFinite(m)) return "";
  if (m < 60) return `${m}m`;
  return m < 60 * 24 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 60 / 24)}d`;
}

export function Bloombread() {
  const [list, setList] = useState(START);
  const [code, setCode] = useState("SPY");
  const [interval, setInterval_] = useState<Interval>(15);
  const [kind, setKind] = useState<Kind>("candles");
  const [studies, setStudies] = useState<Study[]>(["vol", "rsi"]);
  const [status, setStatus] = useState<Status>("connecting");
  const [news, setNews] = useState<News | "loading" | "failed">("loading");
  const [wsb, setWsb] = useState<Wsb | "loading" | "failed">("loading");
  const [value, setValue] = useState("");
  const [note, setNote] = useState<[string, boolean]>(["type help and press quack.", false]);
  const bread = useOs((s) => s.bread);

  // hundreds of prices a second, so they go in here and the screen catches up 5 times a second
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const quotes = useRef(new Map<string, Quote & { moved: number; way: number }>());
  const candles = useRef<Candle[]>([]);
  const refused = useRef(new Set<string>());
  const market = useRef<ReturnType<typeof openMarket> | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const wanted = useRef<string | null>(null);
  const mouse = useRef<{ x: number; y: number } | null>(null);

  const item = list.find((i) => i.code === code) ?? list[0];
  const quote = quotes.current.get(item.symbol);
  const hype = typeof wsb === "object" ? wsb.list : [];
  const live = useRef({ item, interval, list, kind, studies });
  live.current = { item, interval, list, kind, studies };

  useEffect(() => {
    let dirty = false;
    const m = (market.current = openMarket({
      status: (s) => {
        setStatus(s);
        if (s === "connecting") refused.current.clear();
      },
      quote(symbol, q) {
        const old = quotes.current.get(symbol);
        const way = old ? Math.sign(q.last - old.last) : 0;
        quotes.current.set(symbol, {
          ...q,
          way: way || old?.way || 0,
          moved: way ? performance.now() : (old?.moved ?? -Infinity),
        });
        // somebody typed this one in, and it exists
        const { list } = live.current;
        if (symbol === wanted.current && !list.some((i) => i.symbol === symbol)) {
          const code = symbol.replace(/x?\/USD$/, "");
          wanted.current = null;
          setList([...list, { code, symbol, name: "" }]);
          setCode(code);
          setNote([`added ${code}.`, false]);
        }
        dirty = true;
      },
      candles(symbol, interval, fresh, isNew) {
        if (symbol !== live.current.item.symbol || interval !== live.current.interval) return;
        const all = isNew ? [] : candles.current;
        for (const c of fresh) {
          const last = all[all.length - 1];
          if (last?.begin === c.begin) all[all.length - 1] = c;
          else if (!last || c.begin > last.begin) all.push(c);
        }
        candles.current = all;
        dirty = true;
      },
      refused(symbol) {
        refused.current.add(symbol);
        dirty = true;
        if (symbol !== wanted.current) return;
        const code = symbol.replace(/x?\/USD$/, "");
        // not a stock, maybe a coin
        if (symbol.endsWith("x/USD")) {
          wanted.current = `${code}/USD`;
          m.watch([wanted.current]);
        } else {
          wanted.current = null;
          setNote([`${code}: not on Kraken.`, true]);
        }
      },
    }));
    m.watch(START.map((i) => i.symbol));
    m.connect();
    const tick = setInterval(() => {
      if (!dirty) return;
      dirty = false;
      redraw(0);
    }, 200);
    return () => {
      clearInterval(tick);
      m.close();
    };
  }, []);

  useEffect(() => {
    candles.current = [];
    market.current!.show(item.symbol, interval);
    redraw(0);
  }, [item.symbol, interval]);

  useEffect(() => {
    let gone = false;
    const load = () =>
      readNews(item.code === "SPY" ? undefined : item.name || item.code).then(
        (n) => !gone && setNews(n),
        () => !gone && setNews("failed"),
      );
    setNews("loading");
    // not for every row somebody clicks past
    const first = setTimeout(load, 400);
    const again = setInterval(load, 5 * 60_000 + 1000);
    return () => {
      gone = true;
      clearTimeout(first);
      clearInterval(again);
    };
  }, [item.code]);

  useEffect(() => {
    readWsb().then(setWsb, () => setWsb("failed"));
  }, []);

  const draw = () => {
    const { interval, kind, studies } = live.current;
    const look = { interval, kind, studies, price, mouse: mouse.current };
    if (canvas.current) drawChart(canvas.current, candles.current, look);
  };
  const point = (at: typeof mouse.current) => {
    mouse.current = at;
    draw();
  };
  useEffect(() => void draw());
  useEffect(() => {
    const ro = new ResizeObserver(draw);
    ro.observe(canvas.current!);
    return () => ro.disconnect();
  }, []);

  useEffect(() => input.current?.focus({ preventScroll: true }), []);

  const say = (text: string, bad = false) => setNote([text, bad]);
  const flip = (s: Study) =>
    setStudies((on) => (on.includes(s) ? on.filter((o) => o !== s) : [...on, s]));

  function trade(side: "buy" | "sell", what: string, of: Item) {
    const q = quotes.current.get(of.symbol);
    if (!q) return say(`no price for ${of.code} yet.`, true);
    const { cash, held } = get().bread;
    const mine = held[of.code] ?? { count: 0, paid: 0 };
    const at = side === "buy" ? q.ask : q.bid;
    const count =
      what !== "all"
        ? Number(what)
        : side === "sell"
          ? mine.count
          : Math.floor((cash / at) * 100) / 100;
    if (!(count > 0) || !Number.isFinite(count))
      return say(side === "sell" ? `you have no ${of.code}.` : `${side} how many?`, true);
    if (side === "buy" && count * at > cash + 0.005)
      return say(`that's ${money(count * at)} bread and you have ${money(cash)}.`, true);
    if (side === "sell" && count > mine.count + 1e-9)
      return say(`you have ${amount(mine.count)} ${of.code}.`, true);

    const left = side === "buy" ? mine.count + count : mine.count - count;
    // paid is for everything you hold, selling half takes half of it away
    const paid = side === "buy" ? mine.paid + count * at : mine.paid * (left / mine.count);
    const next = { ...held, [of.code]: { count: left, paid } };
    if (left < 1e-6) delete next[of.code];
    set({ bread: { cash: cash + (side === "buy" ? -1 : 1) * count * at, held: next } });
    say(`${side === "buy" ? "bought" : "sold"} ${amount(count)} ${of.code} at ${price(at)}.`);
  }

  function look(raw: string) {
    const code = raw.toUpperCase();
    const known = list.find((i) => i.code === code);
    if (known) {
      setCode(code);
      return say("");
    }
    if (!/^[A-Z0-9.]{1,10}$/.test(code)) return say(`${raw}: type help.`, true);
    if (status !== "live") return say("not connected.", true);
    // stocks end in x over there. if that's not it, it could be a coin
    wanted.current = `${code}x/USD`;
    refused.current.delete(wanted.current);
    market.current!.drop(wanted.current);
    market.current!.watch([wanted.current]);
    say(`looking for ${code}...`);
  }

  function submit() {
    const typed = value.trim().toLowerCase();
    setValue("");
    if (typed[0] === "$") return look(typed.slice(1));
    const [first, second, third] = typed.split(/\s+/);
    if (!first) return;
    if (first === "help" || first === "?") return say(HELP);
    if (first === "reset") {
      set({ bread: { cash: 10_000, held: {} } });
      return say("back to 10,000 bread.");
    }
    if (first === "buy" || first === "sell") {
      const of = third ? list.find((i) => i.code === third.toUpperCase()) : item;
      if (!of) return say(`${third}: look it up first.`, true);
      return trade(first, second ?? "", of);
    }
    const span = INTERVALS.find(([name]) => name === first);
    if (span) return setInterval_(span[1]);
    const shape = KINDS.find((k) => k === first);
    if (shape) return setKind(shape);
    const study = STUDIES.find((s) => s === first);
    if (study) return flip(study);
    if (first === "wsb") {
      const talk = hype[Number(second ?? 1) - 1];
      return talk ? look(talk.code) : say(`wsb: there's no number ${second ?? 1}.`, true);
    }
    if (/^\d+$/.test(first) && typeof news === "object") {
      const story = news.stories[Number(first) - 1];
      if (!story) return say(`there's no headline ${first}.`, true);
      window.open(story.url, "_blank", "noopener");
      return;
    }
    look(first);
  }

  const now = performance.now();
  const rows = Object.entries(bread.held).map(([code, { count, paid }]) => {
    const of = list.find((i) => i.code === code);
    const q = of && quotes.current.get(of.symbol);
    const worth = q ? q.bid * count : paid;
    return { code, count, worth, gain: worth - paid };
  });
  const total = bread.cash + rows.reduce((sum, r) => sum + r.worth, 0);
  const mine = bread.held[item.code];
  const rank = hype.findIndex((m) => m.code === item.code) + 1;

  return (
    <div class="breadbox">
      <div class="bread">
        <form
          class="ask"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <b class="name">Bloombread</b>
          <input
            ref={input}
            value={value}
            onInput={(e) => setValue(e.currentTarget.value)}
            placeholder="ticker or command"
            aria-label="ticker or command"
            spellcheck={false}
            autocomplete="off"
            autocapitalize="off"
          />
          <button>quack</button>
        </form>
        <p class={note[1] ? "note bad" : "note"} aria-live="polite">
          {note[0] || "\u00a0"}
        </p>

        <div class="list">
          <table>
            <tbody>
              {list.map((i) => {
                const q = quotes.current.get(i.symbol);
                const flash = q && now - q.moved < 450 ? (q.way > 0 ? " rose" : " fell") : "";
                return (
                  <tr
                    key={i.code}
                    class={i.code === item.code ? "here" : ""}
                    onClick={() => setCode(i.code)}
                  >
                    <th scope="row">
                      <button title={i.name}>{i.code}</button>
                    </th>
                    <td class={flash}>
                      {q ? price(q.last) : refused.current.has(i.symbol) ? "none" : "-"}
                    </td>
                    <td class={q ? tone(q.change_pct) : ""}>
                      {q ? `${signed(q.change_pct)}%` : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <section class="chart">
          <div class="head">
            <h2>
              {item.code} <small>{item.name}</small>
            </h2>
            {quote && (
              <span class="big">
                {price(quote.last)}{" "}
                <span class={tone(quote.change)}>
                  {signed(quote.change, quote.last < 10 ? 4 : 2)} ({signed(quote.change_pct)}%)
                </span>
              </span>
            )}
            <span class="spans">
              {INTERVALS.map(([name, n]) => (
                <button
                  key={name}
                  class={n === interval ? "on" : ""}
                  onClick={() => setInterval_(n)}
                >
                  {name}
                </button>
              ))}
            </span>
          </div>
          <div class="tools">
            <span class="spans">
              {KINDS.map((k) => (
                <button key={k} class={k === kind ? "on" : ""} onClick={() => setKind(k)}>
                  {k}
                </button>
              ))}
            </span>
            <span class="spans">
              {STUDIES.map((s) => {
                const on = studies.includes(s);
                return (
                  <button key={s} class={on ? "on" : ""} aria-pressed={on} onClick={() => flip(s)}>
                    {s}
                  </button>
                );
              })}
            </span>
          </div>
          <div class="plot">
            <canvas
              ref={canvas}
              aria-label={`${item.code} price chart`}
              onPointerMove={(e) => point({ x: e.offsetX, y: e.offsetY })}
              onPointerLeave={() => point(null)}
            />
            {!candles.current.length && (
              <p>
                {status === "live"
                  ? refused.current.has(item.symbol)
                    ? "Kraken doesn't have this one."
                    : "waiting for prices"
                  : status === "connecting"
                    ? "connecting to Kraken"
                    : "can't reach Kraken, trying again soon"}
              </p>
            )}
          </div>
          <div class="nums">
            {quote && (
              <>
                <span>
                  bid <b>{price(quote.bid)}</b>
                </span>
                <span>
                  ask <b>{price(quote.ask)}</b>
                </span>
                <span>
                  24h low <b>{price(quote.low)}</b>
                </span>
                <span>
                  high <b>{price(quote.high)}</b>
                </span>
              </>
            )}
            {rank > 0 && (
              <span>
                wsb <b>#{rank}</b>
              </span>
            )}
            <span class="deal">
              {mine && <span>you have {amount(mine.count)}</span>}
              <button disabled={!quote} onClick={() => trade("buy", "1", item)}>
                buy 1
              </button>
              <button
                disabled={!quote || !mine}
                onClick={() => trade("sell", String(Math.min(1, mine?.count ?? 0)), item)}
              >
                sell 1
              </button>
            </span>
          </div>
        </section>

        <section class="wsb">
          <h2>
            <b>WSB</b> mentions in 24h
          </h2>
          {wsb === "loading" && <p>asking the apes</p>}
          {wsb === "failed" && <p>couldn't load what they're talking about.</p>}
          <ol>
            {hype.map((m, i) => (
              <li key={m.code} class={m.code === item.code ? "here" : ""}>
                <button
                  title={m.name}
                  style={{ "--hype": `${(m.count / hype[0].count) * 100}%` }}
                  onClick={() => look(m.code)}
                >
                  <small>{i + 1}</small>
                  <b>{m.code}</b>
                  <span class="who">{m.name}</span>
                  <span>{m.count}</span>
                  <span class={tone(m.count - m.before)}>{signed(m.count - m.before, 0)}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>

        <section class="wallet">
          <h2>
            bread <span class="big">{money(total)}</span>{" "}
            <small class={tone(Math.round((total - 10_000) * 100))}>{signed(total - 10_000)}</small>
          </h2>
          <table>
            <tbody>
              <tr>
                <th scope="row">cash</th>
                <td></td>
                <td>{money(bread.cash)}</td>
                <td></td>
              </tr>
              {rows.map((r) => (
                <tr key={r.code}>
                  <th scope="row">{r.code}</th>
                  <td>{amount(r.count)}</td>
                  <td>{money(r.worth)}</td>
                  <td class={tone(Math.round(r.gain * 100))}>{signed(r.gain)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section class="news">
          <h2>
            news <small>{item.code === "SPY" ? "the market" : item.name || item.code}</small>
          </h2>
          {news === "loading" && <p>loading headlines</p>}
          {news === "failed" && <p>couldn't load any headlines.</p>}
          {typeof news === "object" &&
            (news.stories.length ? (
              <ol>
                {news.stories.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer">
                      {s.title}
                    </a>{" "}
                    <small>
                      {s.site} {ago(s.at)}
                    </small>
                  </li>
                ))}
              </ol>
            ) : (
              <p>no headlines.</p>
            ))}
        </section>

        <p class="foot">
          <span class={status}>{status}</span>
          <span>
            prices:{" "}
            <a
              href="https://www.kraken.com/prices/xstocks"
              target="_blank"
              rel="noopener noreferrer"
            >
              Kraken
            </a>
            , stocks are their tokenized version
          </span>
          <span>news: {typeof news === "object" ? news.from : "GDELT"}</span>
          <span>
            wsb:{" "}
            <a href="https://apewisdom.io" target="_blank" rel="noopener noreferrer">
              ApeWisdom
            </a>
            {typeof wsb === "object" && `, ${ago(wsb.at)} old`}
          </span>
          <span>the bread is fake money. not financial advice</span>
        </p>
      </div>
    </div>
  );
}
