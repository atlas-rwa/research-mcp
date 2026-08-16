/** All knobs are environment variables so the server can point at any
 *  deployment of the chain stack without a code change. Defaults target
 *  Robinhood Chain, where the ATLAS agent does its research. The public
 *  testnet endpoints work out of the box; override for mainnet or a
 *  private node. */
export const config = {
  chainName: process.env.CHAIN_NAME ?? "Robinhood Chain",
  /** GeckoTerminal network slug for market data. */
  geckoNetwork: process.env.GECKOTERMINAL_NETWORK ?? "robinhood",
  /** DefiLlama chain name for TVL data. */
  llamaChain: process.env.DEFILLAMA_CHAIN ?? "Robinhood Chain",
  /** EVM JSON-RPC endpoint for on-chain supply and contract reads. */
  rpcUrl: process.env.RPC_URL ?? "https://rpc.testnet.chain.robinhood.com",
  /** Blockscout instance: token index and holder data. */
  blockscoutUrl: (
    process.env.BLOCKSCOUT_URL ?? "https://explorer.testnet.chain.robinhood.com"
  )
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/api(\/v\d+)?$/i, ""),
  /** Base URL of a running ATLAS agent deployment. Optional; enables the
   *  research atlas and observation history tools. */
  atlasApiUrl: (process.env.ATLAS_API_URL ?? "").replace(/\/+$/, ""),
};
