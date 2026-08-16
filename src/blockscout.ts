import { config } from "./config.js";

/** Blockscout instance (the standard explorer for Arbitrum Orbit chains).
 *  EVM JSON-RPC cannot answer "how many holders does this token have", that
 *  needs an index, so holder data and the chain-wide token list come from
 *  here. */

export function blockscoutConfigured(): boolean {
  return Boolean(config.blockscoutUrl);
}

interface TokenInfo {
  holders?: string | number;
  holders_count?: string | number;
  total_supply?: string;
  decimals?: string;
  symbol?: string;
  name?: string;
}

interface HolderEntry {
  address?: { hash?: string };
  value?: string;
}

async function get<T>(path: string): Promise<T | undefined> {
  const res = await fetch(`${config.blockscoutUrl}${path}`, {
    headers: { Accept: "application/json", "User-Agent": "atlas-research-mcp" },
  });
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`Blockscout ${res.status} for ${path}`);
  return (await res.json()) as T;
}

export interface IndexedToken {
  address: string;
  symbol: string;
  name?: string;
  decimals?: number;
  holderCount?: number;
}

/** The chain's ERC-20 index, ranked by holders. Walks a few pages with a
 *  small delay rather than hammering the instance. */
export async function tokenIndex(maxPages = 5): Promise<IndexedToken[]> {
  if (!blockscoutConfigured()) return [];
  const base = `/api/v2/tokens?type=ERC-20`;
  const tokens: IndexedToken[] = [];
  let path: string | null = base;

  interface TokenPage {
    items?: (TokenInfo & { address_hash?: string; address?: string })[];
    next_page_params?: Record<string, unknown> | null;
  }

  for (let page = 0; path && page < maxPages; page++) {
    const body: TokenPage | undefined = await get<TokenPage>(path);
    if (!body) break;
    for (const item of body.items ?? []) {
      const address = (item.address_hash ?? item.address ?? "").toLowerCase();
      const symbol = (item.symbol ?? "").trim();
      if (!address || !symbol) continue;
      tokens.push({
        address,
        symbol: symbol.toUpperCase(),
        name: item.name,
        decimals: item.decimals ? Number(item.decimals) : undefined,
        holderCount: Number(item.holders_count ?? item.holders) || undefined,
      });
    }
    const next: Record<string, unknown> | null | undefined = body.next_page_params;
    path = next
      ? `${base}&${new URLSearchParams(
          Object.fromEntries(Object.entries(next).map(([k, v]) => [k, String(v)]))
        )}`
      : null;
    if (path) await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return tokens;
}

/** Holder count and top-holder concentration for an ERC-20. */
export async function getTokenHolders(address: string): Promise<unknown> {
  if (!blockscoutConfigured()) {
    return { note: "BLOCKSCOUT_URL is not configured, holder data is unavailable." };
  }
  const [info, holders] = await Promise.all([
    get<TokenInfo>(`/api/v2/tokens/${address}`),
    get<{ items?: HolderEntry[] }>(`/api/v2/tokens/${address}/holders`),
  ]);

  if (!info) {
    return { note: `Blockscout has no record of ${address} on ${config.chainName}.`, address };
  }

  const decimals = Number(info.decimals ?? 18);
  const scale = 10 ** (Number.isFinite(decimals) ? decimals : 18);
  const supply = Number(info.total_supply ?? 0) / scale;
  const items = (holders?.items ?? []).slice(0, 10);
  const top10 = items.reduce((sum, item) => sum + Number(item.value ?? 0) / scale, 0);

  return {
    address,
    symbol: info.symbol,
    name: info.name,
    holderCount: Number(info.holders_count ?? info.holders ?? 0) || undefined,
    supply: Number.isFinite(supply) && supply > 0 ? supply : undefined,
    top10SharePct:
      supply > 0 ? Math.round((top10 / supply) * 10000) / 100 : undefined,
    largestHolders: items.slice(0, 5).map((item) => ({
      address: item.address?.hash,
      amount: Number(item.value ?? 0) / scale,
    })),
    chain: config.chainName,
    source: "blockscout",
  };
}
