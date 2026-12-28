// headlines come from GDELT, which reads news sites all over the world and lets anyone search them.
// it only takes one question every 5 seconds, so when it's busy Hacker News has to do

export interface Story {
  title: string;
  url: string;
  site: string;
  at: number;
}

export interface News {
  stories: Story[];
  from: string;
}

const GAP = 5500;
const FRESH = 5 * 60_000;

const kept = new Map<string, { at: number; news: Promise<News> }>();
let next = 0;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

// these links come from outside, so nothing but normal web pages
function clean(stories: Story[]) {
  const seen = new Set<string>();
  return stories.filter((s) => {
    const key = s.title.toLowerCase().slice(0, 60);
    if (!s.title || !/^https?:\/\//i.test(s.url) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// it puts spaces around everything: Apple ' s , 5 . 2 %
const tidy = (title: string) =>
  title
    .replace(/\s+/g, " ")
    .replace(/ ([,.:;!?%)\]’])/g, "$1")
    .replace(/([([$‘]) /g, "$1")
    .replace(/(\w) ?' ?(s|t|re|ve|ll|d|m)\b/g, "$1'$2")
    .replace(/(\d)([.,]) (?=\d)/g, "$1$2")
    .trim();

// 20261228T101500Z
const when = (stamp: string) =>
  Date.parse(stamp.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, "$1-$2-$3T$4:$5:$6Z"));

async function gdelt(query: string): Promise<News> {
  const now = Date.now();
  const turn = Math.max(now, next);
  next = turn + GAP;
  await wait(turn - now);
  const params = new URLSearchParams({
    query: `${query} sourcelang:english`,
    mode: "artlist",
    format: "json",
    sort: "datedesc",
    timespan: "3d",
    maxrecords: "40",
  });
  const r = await fetch(`https://api.gdeltproject.org/api/v2/doc/doc?${params}`, {
    signal: AbortSignal.timeout(12_000),
  });
  // when it's had enough it answers in plain text, and then this throws
  const { articles = [] } = await r.json();
  const stories = clean(
    articles.map((a: any) => ({
      title: tidy(String(a.title ?? "")),
      url: String(a.url),
      site: String(a.domain ?? ""),
      at: when(String(a.seendate)),
    })),
  );
  if (!stories.length) throw new Error("nothing found");
  return { stories, from: "GDELT" };
}

async function hackerNews(query: string): Promise<News> {
  const params = new URLSearchParams({ query, tags: "story", hitsPerPage: "40" });
  const r = await fetch(`https://hn.algolia.com/api/v1/search_by_date?${params}`, {
    signal: AbortSignal.timeout(12_000),
  });
  const { hits } = await r.json();
  const stories = clean(
    hits.map((h: any) => ({
      title: String(h.title ?? ""),
      url: String(h.url || `https://news.ycombinator.com/item?id=${h.objectID}`),
      site: "",
      at: Date.parse(h.created_at),
    })),
  );
  for (const s of stories) s.site = new URL(s.url).hostname.replace(/^www\./, "");
  return { stories, from: "Hacker News" };
}

/** `name` is a company, nothing means the market in general */
export function readNews(name?: string): Promise<News> {
  const key = name ?? "";
  const old = kept.get(key);
  if (old && Date.now() - old.at < FRESH) return old.news;
  const news = gdelt(
    name
      ? `"${name}" (stock OR shares OR investors)`
      : `("stock market" OR "wall street" OR nasdaq)`,
  ).catch(() => hackerNews(name ? `${name} stock` : "stock market"));
  kept.set(key, { at: Date.now(), news });
  news.catch(() => kept.delete(key));
  return news;
}
