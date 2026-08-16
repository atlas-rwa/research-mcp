import { config } from "./config.js";
import { baseTicker, classify } from "./classify.js";
import { gtFetch } from "./gecko.js";
import { tokenIndex } from "./blockscout.js";

/** Market discovery, merged from two sources: Blockscout's ERC-20 index
 *  (every token deployed on the chain, ranked by holders) and
 *  GeckoTerminal's pools (every token that actually trades, ranked by
 *  liquidity). Each token is classified as a tokenized equity or not. */

export interface DiscoveredToken {
  symbol: string;
  name?: string;
  address: string;
  decimals?: number;
  holderCount?: number;
  liquidityUsd?: number;
  source: "blockscout" | "geckoterminal";
  looksLikeEquity: boolean;
  reason: string;
}

interface GeckoIncluded {
  id: string;
  type: string;
  attributes?: {
    address?: string;
    name?: string;
    symbol?: string;
    decimals?: number;
  };
}

interface GeckoPool {
  relationships?: { base_token?: { data?: { id?: string } } };
  attributes?: { reserve_in_usd?: string | null };
}

const CACHE_MS = 5 * 60_000;
let cache: { at: number; tokens: DiscoveredToken[] } | null = null;
let inFlight: Promise<DiscoveredToken[]> | null = null;

/** Concurrent tool calls share one discovery run instead of stampeding the
 *  rate-limited upstream APIs. */
export async function discoverMarkets(force = false): Promise<DiscoveredToken[]> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.tokens;
  if (inFlight) return inFlight;
  inFlight = runDiscovery().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function runDiscovery(): Promise<DiscoveredToken[]> {
  const network = config.geckoNetwork;
  const found = new Map<string, DiscoveredToken>();

  // Blockscout first: it knows every token on the chain, and its holder
  // counts rank the universe even for tokens with no pool yet.
  const indexed = await tokenIndex().catch(() => []);
  for (const token of indexed) {
    const { equity, reason } = classify(token.symbol, token.name);
    found.set(token.address, {
      ...token,
      source: "blockscout",
      looksLikeEquity: equity,
      reason,
    });
  }

  // Top pools by liquidity, then the newest ones, so a freshly listed stock
  // is discovered before it has depth. A GeckoTerminal failure only costs
  // liquidity data; the Blockscout universe above survives it.
  for (const path of [
    `/networks/${network}/pools?page=1&include=base_token`,
    `/networks/${network}/new_pools?page=1&include=base_token`,
  ]) {
    const res = await gtFetch(path).catch(() => null);
    if (!res || res.status === 404) continue; // network not indexed yet
    if (!res.ok) continue;
    const body = (await res.json()) as {
      data?: GeckoPool[];
      included?: GeckoIncluded[];
    };

    const liquidityByToken = new Map<string, number>();
    for (const pool of body.data ?? []) {
      const id = pool.relationships?.base_token?.data?.id;
      if (!id) continue;
      const reserve = Number(pool.attributes?.reserve_in_usd ?? 0);
      liquidityByToken.set(id, (liquidityByToken.get(id) ?? 0) + reserve);
    }

    for (const token of body.included ?? []) {
      if (token.type !== "token") continue;
      const address = (token.attributes?.address ?? "").toLowerCase();
      const symbol = (token.attributes?.symbol ?? "").trim();
      if (!address || !symbol) continue;
      const { equity, reason } = classify(symbol, token.attributes?.name);
      const liquidityUsd = liquidityByToken.get(token.id);
      const existing = found.get(address);
      if (existing) {
        existing.liquidityUsd = Math.max(existing.liquidityUsd ?? 0, liquidityUsd ?? 0);
        continue;
      }
      found.set(address, {
        symbol: symbol.toUpperCase(),
        name: token.attributes?.name,
        address,
        decimals: token.attributes?.decimals,
        liquidityUsd,
        source: "geckoterminal",
        looksLikeEquity: equity,
        reason,
      });
    }
  }

  const tokens = [...found.values()].sort(
    (a, b) =>
      (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0) ||
      (b.holderCount ?? 0) - (a.holderCount ?? 0)
  );
  cache = { at: Date.now(), tokens };
  return tokens;
}

export function isAddress(value: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(value.trim());
}

/** Resolve a ticker or address to a contract address using the discovered
 *  universe. Tickers match exactly first, then by base ticker (TSLA finds
 *  TSLAx). */
export async function resolveAddress(query: string): Promise<string | null> {
  const trimmed = query.trim();
  if (isAddress(trimmed)) return trimmed.toLowerCase();

  const upper = trimmed.toUpperCase();
  const tokens = await discoverMarkets();
  const exact = tokens.find((t) => t.symbol === upper);
  if (exact) return exact.address;
  const base = tokens.find(
    (t) => t.looksLikeEquity && baseTicker(t.symbol) === baseTicker(upper)
  );
  return base?.address ?? null;
}

export async function knownSymbols(): Promise<string[]> {
  const tokens = await discoverMarkets().catch(() => [] as DiscoveredToken[]);
  return tokens.filter((t) => t.looksLikeEquity).map((t) => t.symbol);
}
