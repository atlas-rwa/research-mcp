import { config } from "./config.js";

/** DefiLlama protocols API, free, keyless. Reports the chain's whole TVL
 *  landscape with the RWA-category subset called out separately. */

const PROTOCOLS_URL = "https://api.llama.fi/protocols";

interface LlamaProtocol {
  name: string;
  category?: string;
  chains?: string[];
  chainTvls?: Record<string, number>;
  change_1d?: number | null;
  change_7d?: number | null;
  url?: string;
}

let cache: { at: number; data: unknown } | null = null;
const CACHE_MS = 5 * 60_000; // the list is ~2 MB; don't refetch every call

export async function chainTvl(): Promise<unknown> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.data;

  const res = await fetch(PROTOCOLS_URL);
  if (!res.ok) throw new Error(`DefiLlama failed: ${res.status}`);
  const protocols = (await res.json()) as LlamaProtocol[];

  const chain = config.llamaChain;
  const onChain = protocols
    .filter((p) => (p.chains ?? []).includes(chain) && (p.chainTvls?.[chain] ?? 0) > 0)
    .map((p) => ({
      protocol: p.name,
      category: p.category,
      tvlOnChainUsd: Math.round(p.chainTvls?.[chain] ?? 0),
      change1dPct: roundOrNull(p.change_1d),
      change7dPct: roundOrNull(p.change_7d),
      url: p.url,
    }))
    .sort((a, b) => b.tvlOnChainUsd - a.tvlOnChainUsd);

  const totalUsd = onChain.reduce((sum, p) => sum + p.tvlOnChainUsd, 0);
  const rwa = onChain.filter((p) => p.category === "RWA");
  const venues = onChain.filter(
    (p) => p.category === "Dexs" || p.category === "Dexes"
  );

  const data = {
    asOf: new Date().toISOString(),
    chain,
    totalTvlUsd: totalUsd,
    protocolCount: onChain.length,
    topProtocols: onChain.slice(0, 15),
    tradingVenues: {
      count: venues.length,
      tvlUsd: venues.reduce((sum, p) => sum + p.tvlOnChainUsd, 0),
      top: venues.slice(0, 5),
    },
    rwaCategory: {
      count: rwa.length,
      tvlUsd: rwa.reduce((sum, p) => sum + p.tvlOnChainUsd, 0),
      protocols: rwa.slice(0, 10),
    },
    note:
      onChain.length === 0
        ? `DefiLlama does not list protocols on "${chain}" yet. Set DEFILLAMA_CHAIN if the chain is indexed under a different name.`
        : rwa.length === 0
          ? `No protocol on ${chain} is categorised as RWA by DefiLlama. Tokenized equities here trade on general venues, so read the DEX and lending TVL instead.`
          : undefined,
  };
  cache = { at: Date.now(), data };
  return data;
}

function roundOrNull(n: number | null | undefined): number | null {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}
