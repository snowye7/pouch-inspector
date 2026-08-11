import {
  defineChain,
  fallback,
  getAddress,
  http,
  type Address,
} from "viem";

export type SupportedChainId = 1029 | 199;

const DEFAULT_ALLOWANCE_MODULES = {
  1029: "0xc9aa877ff092e332e8D939014552a8E4741730a8",
  199: "0xBCD21535627757363257A3fcbac8a28C5656c201",
} as const satisfies Record<SupportedChainId, Address>;

function rpcUrls(value: string | undefined, defaults: string[]) {
  const configured = value
    ?.split(",")
    .map((url) => url.trim())
    .filter(Boolean);

  return configured?.length ? configured : defaults;
}

const testnetRpcUrls = rpcUrls(process.env.BTTC_TESTNET_RPC_URLS, [
  "https://pre-rpc.bt.io/",
  "https://pre-rpc.bittorrentchain.io/",
]);

const mainnetRpcUrls = rpcUrls(process.env.BTTC_MAINNET_RPC_URLS, [
  "https://rpc.bt.io/",
  "https://rpc.bittorrentchain.io/",
]);

export const bttcTestnet = defineChain({
  id: 1029,
  name: "BTTC Testnet",
  nativeCurrency: { name: "BitTorrent", symbol: "BTT", decimals: 18 },
  rpcUrls: { default: { http: testnetRpcUrls } },
  blockExplorers: {
    default: { name: "BTTCScan Testnet", url: "https://testnet.bttcscan.com" },
  },
});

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
  1029: {
    chain: bttcTestnet,
    shortName: "测试链",
    accent: "violet",
    allowanceModuleAddress: getAddress(
      process.env.SPENDING_LIMIT_MODULE_ADDRESS_1029 ??
        DEFAULT_ALLOWANCE_MODULES[1029],
    ),
  },
  199: {
    chain: bttcMainnet,
    shortName: "主链",
    accent: "blue",
    allowanceModuleAddress: getAddress(
      process.env.SPENDING_LIMIT_MODULE_ADDRESS_199 ??
        DEFAULT_ALLOWANCE_MODULES[199],
    ),
  },
} satisfies Record<
  SupportedChainId,
  {
    chain: typeof bttcTestnet | typeof bttcMainnet;
    shortName: string;
    accent: string;
    allowanceModuleAddress: Address;
  }
>;

export function isSupportedChainId(value: number): value is SupportedChainId {
  return value === 1029 || value === 199;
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
