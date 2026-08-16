#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { config } from "./config.js";
import { discoverMarkets, knownSymbols, resolveAddress } from "./discovery.js";
import { tokenMarket } from "./gecko.js";
import { getTokenContract, getTokenSupply, rpcConfigured } from "./evm.js";
import { chainTvl } from "./llama.js";
import { getTokenHolders } from "./blockscout.js";
import { agentStatus, listAtlases, observationHistory } from "./atlas.js";

const server = new McpServer({
  name: "atlas-research",
  version: "0.2.0",
});

function json(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function fail(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

async function unknownTokenNote(token: string): Promise<string> {
  const symbols = await knownSymbols();
  return `Unknown token "${token}". ${
    symbols.length > 0
      ? `Discovered tickers: ${symbols.slice(0, 12).join(", ")}. Call list_markets for the full set, or pass a 0x contract address.`
      : "No markets discovered yet; call list_markets first, or pass a 0x contract address."
  }`;
}

server.tool(
  "list_markets",
  `The tokenized stocks that exist on ${config.chainName}, discovered from the chain's trading pools rather than a hand written list. Returns ticker, contract address, liquidity, and why each was classified as an equity or not. Call this first to learn what is available to research.`,
  {
    refresh: z
      .boolean()
      .optional()
      .describe("Re-run discovery instead of using the cached universe (slower). Default false."),
    includeNonEquity: z
      .boolean()
      .optional()
      .describe("Also return tokens classified as stablecoins, wrapped assets or pool tokens. Default false."),
  },
  async ({ refresh, includeNonEquity }) => {
    const tokens = await discoverMarkets(refresh === true);
    const filtered = includeNonEquity === true ? tokens : tokens.filter((t) => t.looksLikeEquity);
    return json({
      chain: config.chainName,
      totalTokensSeen: tokens.length,
      marketCount: filtered.length,
      markets: filtered.slice(0, 60),
      note:
        filtered.length === 0
          ? `No markets discovered on ${config.chainName}. The chain may not be indexed by GeckoTerminal under network slug "${config.geckoNetwork}".`
          : "Classification is a heuristic over symbol and name; verify anything surprising with verify_token_contract.",
    });
  }
);

server.tool(
  "get_token_market",
  `Market view of a tokenized stock on ${config.chainName}: price, 1h/24h price change, market cap, pool liquidity, and 24h volume, via GeckoTerminal. Accepts a ticker (TSLA finds TSLAx) or an ERC-20 contract address.`,
  {
    token: z.string().describe("Ticker (e.g. 'TSLA') or 0x contract address"),
  },
  async ({ token }) => {
    const address = await resolveAddress(token);
    if (!address) return fail(await unknownTokenNote(token));
    return json(await tokenMarket(address));
  }
);

server.tool(
  "get_token_supply",
  `Source of truth: read an ERC-20's total supply directly from ${config.chainName} JSON-RPC at the current block. Use to verify issuance and redemption of a tokenized stock. Accepts a ticker or contract address.${rpcConfigured() ? "" : " Currently unavailable: RPC_URL is not configured."}`,
  {
    token: z.string().describe("Ticker or ERC-20 contract address (0x...)"),
  },
  async ({ token }) => {
    const address = await resolveAddress(token);
    if (!address) return fail(await unknownTokenNote(token));
    try {
      return json(await getTokenSupply(address));
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  }
);

server.tool(
  "verify_token_contract",
  `Source of truth: verify an ERC-20 contract on ${config.chainName}: whether bytecode is deployed at the address, its on-chain name/symbol/decimals, the current block, and the chain id the RPC reports. Use before trusting a market quote.${rpcConfigured() ? "" : " Currently unavailable: RPC_URL is not configured."}`,
  {
    token: z.string().describe("Ticker or ERC-20 contract address (0x...)"),
  },
  async ({ token }) => {
    const address = await resolveAddress(token);
    if (!address) return fail(await unknownTokenNote(token));
    try {
      return json(await getTokenContract(address));
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  }
);

server.tool(
  "get_token_holders",
  `Holder count and top-10 holder concentration for an ERC-20 on ${config.chainName}, from the Blockscout index. Use to analyze how concentrated ownership of a tokenized asset is. Accepts a ticker or contract address.`,
  {
    token: z.string().describe("Ticker or ERC-20 contract address (0x...)"),
  },
  async ({ token }) => {
    const address = await resolveAddress(token);
    if (!address) return fail(await unknownTokenNote(token));
    try {
      return json(await getTokenHolders(address));
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  }
);

server.tool(
  "chain_tvl",
  `Where capital sits on ${config.chainName}, from DefiLlama: total TVL, the largest protocols with 1d/7d change, the DEX venues where tokenized stocks actually trade, and the RWA-category subset. Use for market structure, venue depth, and trend analysis.`,
  {},
  async () => json(await chainTvl())
);

server.tool(
  "list_research_atlases",
  "The ATLAS agent's published research atlases: autonomous analyses of tokenized stocks and the RWA ecosystem, one per cycle, newest first. Each records the current conclusion, what changed since the previous atlas, and the evidence behind it. Requires ATLAS_API_URL.",
  {
    limit: z.number().int().min(1).max(200).optional().describe("Max atlases to return, default 10."),
  },
  async ({ limit }) => json(await listAtlases(limit ?? 10))
);

server.tool(
  "get_observation_history",
  "The ATLAS agent's recorded observation time series, for trend detection and day-over-day comparison. Keys: a ticker like 'TSLA' (price snapshots), 'chain-tvl' (TVL), or a contract address (on-chain supply and holders). Requires ATLAS_API_URL.",
  {
    key: z.string().describe("Ticker, 'chain-tvl', or contract address"),
    limit: z.number().int().min(1).max(2000).optional().describe("Max snapshots, default 50."),
  },
  async ({ key, limit }) => json(await observationHistory(key, limit ?? 50))
);

server.tool(
  "get_agent_status",
  "Status of the ATLAS research agent: model, chain configuration, publish interval, atlas count, and memory stats. Requires ATLAS_API_URL.",
  {},
  async () => json(await agentStatus())
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`ATLAS research mcp server running on stdio (chain: ${config.chainName})`);
}

main().catch((err) => {
  console.error("fatal:", err);
  process.exit(1);
});
