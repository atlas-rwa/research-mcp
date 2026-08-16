import { config } from "./config.js";

/** GeckoTerminal public API: free, keyless. Free tier allows roughly 30
 *  calls a minute, so requests are serialised behind a minimum gap with a
 *  backoff retry on 429. */

const BASE = "https://api.geckoterminal.com/api/v2";
const MIN_GAP_MS = 2_100;
const MAX_RETRIES = 3;

let queue: Promise<unknown> = Promise.resolve();
let lastCallAt = 0;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function gtFetch(path: string): Promise<Response> {
  const run = async (): Promise<Response> => {
    for (let attempt = 0; ; attempt++) {
      const wait = MIN_GAP_MS - (Date.now() - lastCallAt);
      if (wait > 0) await sleep(wait);
      lastCallAt = Date.now();

      const res = await fetch(`${BASE}${path}`, {
        headers: { Accept: "application/json;version=20230302" },
      });
      if (res.status !== 429 || attempt >= MAX_RETRIES) return res;

      const retryAfter = Number(res.headers.get("retry-after"));
      await sleep(
        Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : 4_000 * (attempt + 1)
      );
    }
  };

  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}

async function get<T>(path: string): Promise<T | undefined> {
  const res = await gtFetch(path);
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`GeckoTerminal ${res.status} for ${path}`);
  return (await res.json()) as T;
}

interface TokenAttributes {
  address: string;
  name?: string;
  symbol?: string;
  decimals?: number;
  price_usd?: string | null;
  fdv_usd?: string | null;
  market_cap_usd?: string | null;
  total_reserve_in_usd?: string | null;
  volume_usd?: { h24?: string | null };
}

interface PoolAttributes {
  name?: string;
  price_change_percentage?: { h1?: string | null; h24?: string | null };
  reserve_in_usd?: string | null;
}

const QUOTE_TTL_MS = 90_000;
const quoteCache = new Map<string, { at: number; value: unknown }>();

/** Market view of one token by contract address: price, change, market cap,
 *  liquidity, volume, deepest pool. */
export async function tokenMarket(address: string): Promise<unknown> {
  const key = address.toLowerCase();
  const cached = quoteCache.get(key);
  if (cached && Date.now() - cached.at < QUOTE_TTL_MS) return cached.value;

  const network = config.geckoNetwork;
  const token = await get<{ data?: { attributes?: TokenAttributes } }>(
    `/networks/${network}/tokens/${address}`
  );
  if (!token?.data?.attributes) {
    return {
      note: `No market data indexed for ${address} on ${config.chainName}. On-chain reads still work via get_token_supply and verify_token_contract.`,
      address,
      network,
    };
  }
  const attributes = token.data.attributes;

  // Price change lives on pools, not on the token itself.
  const pools = await get<{ data?: { attributes?: PoolAttributes }[] }>(
    `/networks/${network}/tokens/${address}/pools?page=1`
  ).catch(() => undefined);
  const deepest = pools?.data
    ?.map((pool) => pool.attributes)
    .filter((a): a is PoolAttributes => Boolean(a))
    .sort((a, b) => num(b.reserve_in_usd) - num(a.reserve_in_usd))[0];

  const value = {
    symbol: attributes.symbol,
    name: attributes.name,
    address,
    chain: config.chainName,
    usdPrice: round(num(attributes.price_usd), 6),
    priceChange1hPct: round(num(deepest?.price_change_percentage?.h1), 3),
    priceChange24hPct: round(num(deepest?.price_change_percentage?.h24), 3),
    marketCapUsd: round(num(attributes.market_cap_usd) || num(attributes.fdv_usd), 0),
    liquidityUsd: round(num(attributes.total_reserve_in_usd), 0),
    volume24hUsd: round(num(attributes.volume_usd?.h24), 0),
    deepestPool: deepest?.name,
    poolCount: pools?.data?.length,
    source: "geckoterminal",
  };
  quoteCache.set(key, { at: Date.now(), value });
  return value;
}

function num(value: string | null | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function round(n: number, digits: number): number | undefined {
  if (!Number.isFinite(n) || n === 0) return undefined;
  const factor = 10 ** digits;
  return Math.round(n * factor) / factor;
}
