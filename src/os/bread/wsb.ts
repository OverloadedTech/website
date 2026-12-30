// what r/wallstreetbets is talking about. the build puts it there, see getWsb in build.mjs

export interface Mention {
  code: string;
  name: string;
  /** in the last 24 hours, and in the 24 before that */
  count: number;
  before: number;
}

export interface Wsb {
  at: number;
  list: Mention[];
}

export async function readWsb(): Promise<Wsb> {
  const r = await fetch("/wsb.json");
  if (!r.ok) throw new Error("no wsb.json");
  return r.json();
}
