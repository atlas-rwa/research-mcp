/** Heuristic classification of a token as a tokenized equity, ported from
 *  the ATLAS agent's discovery module so both systems agree on what counts
 *  as a stock. */

const NOT_EQUITY = new Set([
  "USDC", "USDC.E", "USDT", "USDT0", "DAI", "USDS", "USDE", "SUSDE", "FRAX",
  "LUSD", "PYUSD", "GHO", "CRVUSD", "USDY", "BUIDL", "USD1",
  "ETH", "WETH", "WSTETH", "RETH", "WEETH", "CBETH", "STETH",
  "BTC", "WBTC", "CBBTC", "TBTC",
  "ARB", "OP", "MATIC", "SOL", "BNB", "AVAX", "LINK", "UNI", "AAVE", "CRV",
  "GMX", "PENDLE", "RDNT", "MAGIC", "GRAIL", "RBH", "WRBH",
]);

const LISTED_TICKERS = new Set([
  "AAPL", "MSFT", "NVDA", "GOOG", "GOOGL", "AMZN", "META", "TSLA", "AVGO",
  "BRK", "BRKB", "LLY", "JPM", "MA", "XOM", "UNH", "COST", "WMT", "PG",
  "JNJ", "HD", "ABBV", "MRK", "CVX", "KO", "PEP", "ADBE", "CRM", "AMD",
  "NFLX", "TMO", "MCD", "CSCO", "ACN", "ABT", "LIN", "INTC", "INTU", "TXN",
  "QCOM", "IBM", "NOW", "DIS", "CAT", "GE", "VZ", "CMCSA", "PFE",
  "AMGN", "NKE", "UPS", "RTX", "HON", "LOW", "SPGI", "BA", "GS", "MS",
  "BLK", "AXP", "BKNG", "SBUX", "PLTR", "UBER", "MU", "ARM", "SMCI", "DELL",
  "ORCL", "PANW", "SNOW", "CRWD", "SHOP", "SQ", "PYPL", "ABNB", "LYFT",
  "RIVN", "LCID", "GM", "DAL", "AAL", "MMM", "DE", "LMT", "NOC",
  "COIN", "HOOD", "MSTR", "MARA", "RIOT", "CLSK",
  "BABA", "NIO", "PDD", "JD", "TSM", "ASML", "SAP", "NVO", "SONY", "TM",
  "SPOT", "ROKU", "PINS", "SNAP", "ZM", "DOCU", "TWLO", "NET", "DDOG",
  "MDB", "TEAM", "WDAY", "ADSK", "EA", "TTWO", "RBLX", "DKNG",
  "GME", "AMC", "BB", "NOK", "SOFI", "AFRM", "UPST", "CVNA",
  "SPY", "QQQ", "IWM", "DIA", "VOO", "VTI", "VEA", "VWO", "EEM", "EFA",
  "ARKK", "XLF", "XLE", "XLK", "XLV", "SMH", "SOXX", "TLT", "IEF", "HYG",
  "GLD", "SLV", "USO",
]);

/** Company names for common tokenized tickers. On Robinhood Chain the stock
 *  tokens carry plain names ("Tesla", "Palantir Technologies") with no issuer
 *  suffix, so a ticker match needs the name to corroborate against the actual
 *  company before it counts as an equity. */
const COMPANY_NAMES: Record<string, string[]> = {
  AAPL: ["apple"], MSFT: ["microsoft"], NVDA: ["nvidia"],
  GOOG: ["alphabet", "google"], GOOGL: ["alphabet", "google"],
  AMZN: ["amazon"], META: ["meta"], TSLA: ["tesla"], AVGO: ["broadcom"],
  LLY: ["eli lilly", "lilly"], JPM: ["jpmorgan", "jp morgan"],
  MA: ["mastercard"], XOM: ["exxon"], UNH: ["unitedhealth"],
  COST: ["costco"], WMT: ["walmart"], PG: ["procter"],
  JNJ: ["johnson & johnson", "johnson and johnson"], HD: ["home depot"],
  ABBV: ["abbvie"], MRK: ["merck"], CVX: ["chevron"], KO: ["coca-cola", "coca cola"],
  PEP: ["pepsico", "pepsi"], ADBE: ["adobe"], CRM: ["salesforce"], AMD: ["amd", "advanced micro"],
  NFLX: ["netflix"], TMO: ["thermo fisher"], MCD: ["mcdonald"], CSCO: ["cisco"],
  ACN: ["accenture"], ABT: ["abbott"], LIN: ["linde"], INTC: ["intel"],
  INTU: ["intuit"], TXN: ["texas instruments"], QCOM: ["qualcomm"], IBM: ["ibm"],
  NOW: ["servicenow"], DIS: ["disney"], CAT: ["caterpillar"], GE: ["general electric", "ge aerospace"],
  VZ: ["verizon"], CMCSA: ["comcast"], PFE: ["pfizer"], AMGN: ["amgen"],
  NKE: ["nike"], UPS: ["united parcel"], RTX: ["rtx", "raytheon"], HON: ["honeywell"],
  LOW: ["lowe"], SPGI: ["s&p global"], BA: ["boeing"], GS: ["goldman"],
  MS: ["morgan stanley"], BLK: ["blackrock"], AXP: ["american express"],
  BKNG: ["booking"], SBUX: ["starbucks"], PLTR: ["palantir"], UBER: ["uber"],
  MU: ["micron"], ARM: ["arm"], SMCI: ["super micro"], DELL: ["dell"],
  ORCL: ["oracle"], PANW: ["palo alto"], SNOW: ["snowflake"], CRWD: ["crowdstrike"],
  SHOP: ["shopify"], SQ: ["block"], PYPL: ["paypal"], ABNB: ["airbnb"],
  LYFT: ["lyft"], RIVN: ["rivian"], LCID: ["lucid"], GM: ["general motors"],
  DAL: ["delta"], AAL: ["american airlines"], MMM: ["3m"], DE: ["deere"],
  LMT: ["lockheed"], NOC: ["northrop"], COIN: ["coinbase"], HOOD: ["robinhood"],
  MSTR: ["microstrategy", "strategy"], MARA: ["mara", "marathon"], RIOT: ["riot"],
  CLSK: ["cleanspark"], BABA: ["alibaba"], NIO: ["nio"], PDD: ["pdd", "pinduoduo"],
  JD: ["jd.com", "jd com"], TSM: ["taiwan semiconductor", "tsmc"], ASML: ["asml"],
  SAP: ["sap"], NVO: ["novo nordisk"], SONY: ["sony"], TM: ["toyota"],
  SPOT: ["spotify"], ROKU: ["roku"], PINS: ["pinterest"], SNAP: ["snap"],
  ZM: ["zoom"], DOCU: ["docusign"], TWLO: ["twilio"], NET: ["cloudflare"],
  DDOG: ["datadog"], MDB: ["mongodb"], TEAM: ["atlassian"], WDAY: ["workday"],
  ADSK: ["autodesk"], EA: ["electronic arts"], TTWO: ["take-two", "take two"],
  RBLX: ["roblox"], DKNG: ["draftkings"], GME: ["gamestop"], AMC: ["amc"],
  BB: ["blackberry"], NOK: ["nokia"], SOFI: ["sofi"], AFRM: ["affirm"],
  UPST: ["upstart"], CVNA: ["carvana"],
  SPY: ["spdr s&p 500", "spdr s p 500", "s&p 500"], QQQ: ["invesco qqq", "qqq"],
  IWM: ["ishares russell 2000", "russell 2000"], DIA: ["spdr dow", "dow jones"],
  VOO: ["vanguard s&p 500", "vanguard s p 500"], VTI: ["vanguard total"],
  GLD: ["spdr gold", "gold shares"], SLV: ["ishares silver", "silver"],
  ARKK: ["ark innovation"], TLT: ["ishares 20", "treasury bond"],
};

function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.,]/g, "")
    .replace(/\b(inc|corp|corporation|co|company|plc|ltd|holdings?|class [ab]|the)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function nameMatchesCompany(symbol: string, name: string): boolean {
  const expected = COMPANY_NAMES[symbol];
  if (!expected) return false;
  const norm = normalizeName(name);
  return expected.some(
    (candidate) => norm === candidate || norm.startsWith(candidate + " ") || norm.startsWith(candidate)
  );
}

const NON_EQUITY_WORDS =
  /(stable|wrapped|staked|bridged|liquidity|pool|vault|receipt|lp token|governance|reward|meme|inu|doge|pepe)/i;

const EQUITY_WORDS =
  /(tokeni[sz]ed|xstock|common stock|stock token|equity token|share token|class [ab] (common )?stock)/i;

const ISSUER_SUFFIX = /[•·|]\s*[A-Za-z0-9 .&'-]{2,30}\s+token\s*$/i;

const TICKER_SHAPE = /^[A-Z]{1,6}([.\-][A-Z]{1,3})?$/;

/** Strip issuer decorations: TSLAx, xTSLA, TSLA.rh, TSLA-RH all mean TSLA. */
export function baseTicker(symbol: string): string {
  return symbol
    .toUpperCase()
    .replace(/[.\-_](RH|X|S|T)$/i, "")
    .replace(/^X(?=[A-Z]{2,5}$)/, "")
    .replace(/X$/, "");
}

export function classify(
  symbol: string,
  name?: string
): { equity: boolean; reason: string } {
  const upper = symbol.toUpperCase();
  const base = baseTicker(upper);

  if (NOT_EQUITY.has(upper) || NOT_EQUITY.has(base)) {
    return { equity: false, reason: "known non-equity ticker" };
  }
  if (name && NON_EQUITY_WORDS.test(name)) {
    return { equity: false, reason: "name describes a wrapper, pool or meme token" };
  }
  if (/[/ ]/.test(symbol)) {
    return { equity: false, reason: "symbol looks like a pair or LP token" };
  }
  if (name && ISSUER_SUFFIX.test(name)) {
    return TICKER_SHAPE.test(upper)
      ? { equity: true, reason: "issuer-suffixed token name" }
      : { equity: false, reason: "issuer-suffixed name but the symbol is not a ticker" };
  }
  if (name && EQUITY_WORDS.test(name)) {
    return { equity: true, reason: "token name states it tokenizes an equity" };
  }
  if (LISTED_TICKERS.has(upper) || LISTED_TICKERS.has(base)) {
    const ticker = LISTED_TICKERS.has(upper) ? upper : base;
    if (name && (nameMatchesCompany(ticker, name) || nameMatchesCompany(upper, name))) {
      return { equity: true, reason: `symbol and name both match listed company ${ticker}` };
    }
    return {
      equity: false,
      reason: `symbol matches listed ticker ${ticker}, but the name does not identify the company or a tokenized instrument`,
    };
  }
  return {
    equity: false,
    reason: "not a recognised ticker and the name does not mention an equity",
  };
}
