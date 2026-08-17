import {
  defineChain,
  fallback,
  getAddress,
  http,
  type Address,
} from "viem";

export type SupportedChainId = 199;

const DEFAULT_ALLOWANCE_MODULE =
  "0x16BCa101708E13Ba6e34fd6Fdc772eB16E979206";

function rpcUrls(value: string | undefined, defaults: string[]) {
  const configured = value
    ?.split(",")
    .map((url) => url.trim())
    .filter(Boolean);

  return configured?.length ? configured : defaults;
}

const mainnetRpcUrls = rpcUrls(process.env.BTTC_MAINNET_RPC_URLS, [
  "https://rpc.bt.io/",
  "https://rpc.bittorrentchain.io/",
]);

export const bttcMainnet = defineChain({
  id: 199,
  name: "BTTC Mainnet",
  nativeCurrency: { name: "BitTorrent", symbol: "BTT", decimals: 18 },
  rpcUrls: { default: { http: mainnetRpcUrls } },
  blockExplorers: {
    default: { name: "BTTCScan", url: "https://scan.bittorrentchain.io" },
  },
});

const configs = {
  199: {
    chain: bttcMainnet,
    shortName: "主链",
    accent: "blue",
    allowanceModuleAddress: getAddress(
      process.env.SPENDING_LIMIT_MODULE_ADDRESS_199 ??
        DEFAULT_ALLOWANCE_MODULE,
    ),
  },
} satisfies Record<
  SupportedChainId,
  {
    chain: typeof bttcMainnet;
    shortName: string;
    accent: string;
    allowanceModuleAddress: Address;
  }
>;

export function isSupportedChainId(value: number): value is SupportedChainId {
  return value === 199;
}

export function getChainConfig(chainId: SupportedChainId) {
  return configs[chainId];
}

export function getRpcTransport(chainId: SupportedChainId) {
  const urls = configs[chainId].chain.rpcUrls.default.http;
  return fallback(
    urls.map((url) =>
      http(url, { batch: true, retryCount: 0, timeout: 7_000 }),
    ),
    { retryCount: 0 },
  );
}
