import { config } from "./config.js";

/** Direct EVM JSON-RPC reads: the source of truth for supply and contract
 *  identity. Hand-rolled ERC-20 calls, no web3 library. Requires RPC_URL. */

interface RpcResponse<T> {
  result?: T;
  error?: { code: number; message: string };
}

const SELECTOR = {
  totalSupply: "0x18160ddd",
  decimals: "0x313ce567",
  symbol: "0x95d89b41",
  name: "0x06fdde03",
} as const;

export function rpcConfigured(): boolean {
  return Boolean(config.rpcUrl);
}

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  if (!config.rpcUrl) {
    throw new Error(
      `No EVM RPC configured. Set RPC_URL to a ${config.chainName} endpoint to enable on-chain reads.`
    );
  }
  const res = await fetch(config.rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`${config.chainName} RPC HTTP ${res.status}`);
  const data = (await res.json()) as RpcResponse<T>;
  if (data.error) throw new Error(`${config.chainName} RPC: ${data.error.message}`);
  if (data.result === undefined) throw new Error(`${config.chainName} RPC: empty result`);
  return data.result;
}

function call(to: string, selector: string): Promise<string> {
  return rpc<string>("eth_call", [{ to, data: selector }, "latest"]);
}

function toBigInt(hex: string): bigint {
  return hex && hex !== "0x" ? BigInt(hex) : 0n;
}

function decodeString(hex: string): string | undefined {
  const body = hex.replace(/^0x/, "");
  if (body.length < 128) {
    const bytes32 = Buffer.from(body, "hex").toString("utf8").replace(/\0+$/, "");
    return bytes32.trim() || undefined;
  }
  const length = Number(BigInt("0x" + body.slice(64, 128)));
  if (!Number.isFinite(length) || length === 0) return undefined;
  const chars = body.slice(128, 128 + length * 2);
  return Buffer.from(chars, "hex").toString("utf8").trim() || undefined;
}

function toUnits(raw: bigint, decimals: number): number {
  if (decimals === 0) return Number(raw);
  const base = 10n ** BigInt(decimals);
  const whole = raw / base;
  const fraction = Number(raw % base) / Number(base);
  return Number(whole) + fraction;
}

async function getBlockNumber(): Promise<number> {
  return Number(toBigInt(await rpc<string>("eth_blockNumber", [])));
}

async function getChainId(): Promise<number> {
  return Number(toBigInt(await rpc<string>("eth_chainId", [])));
}

export async function getTokenSupply(address: string): Promise<unknown> {
  const [supplyHex, decimalsHex, blockNumber] = await Promise.all([
    call(address, SELECTOR.totalSupply),
    call(address, SELECTOR.decimals),
    getBlockNumber(),
  ]);

  const decimals = Number(toBigInt(decimalsHex));
  const raw = toBigInt(supplyHex);

  return {
    address,
    supply: toUnits(raw, decimals),
    rawSupply: raw.toString(),
    decimals,
    blockNumber,
    chain: config.chainName,
    source: "evm-rpc",
  };
}

export async function getTokenContract(address: string): Promise<unknown> {
  const [code, symbolHex, nameHex, decimalsHex, blockNumber, chainId] =
    await Promise.all([
      rpc<string>("eth_getCode", [address, "latest"]),
      call(address, SELECTOR.symbol).catch(() => "0x"),
      call(address, SELECTOR.name).catch(() => "0x"),
      call(address, SELECTOR.decimals).catch(() => "0x"),
      getBlockNumber(),
      getChainId(),
    ]);

  const deployed = Boolean(code && code !== "0x");
  return {
    address,
    deployed,
    symbol: decodeString(symbolHex),
    name: decodeString(nameHex),
    decimals: decimalsHex === "0x" ? undefined : Number(toBigInt(decimalsHex)),
    bytecodeBytes: deployed ? (code.length - 2) / 2 : 0,
    blockNumber,
    chainId,
    chain: config.chainName,
    source: "evm-rpc",
  };
}
