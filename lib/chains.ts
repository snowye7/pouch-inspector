import {
  defineChain,
  fallback,
  getAddress,
  http,
  type Address,
} from "viem";

export type SupportedChainId = 199 | 688_689 | 1_672;
export type ChainFamily = "bttc" | "pharos";
export type SafeEnvironment = "test" | "production";

export const DEFAULT_CHAIN_FAMILY: ChainFamily = "bttc";
export const DEFAULT_CHAIN_ID: SupportedChainId = 199;
export const DEFAULT_SAFE_ENVIRONMENT: SafeEnvironment = "test";

export const CHAIN_FAMILY_OPTIONS = [
  { value: "bttc", label: "BTTC", description: "主网 · Chain ID 199", icon: "BT" },
  { value: "pharos", label: "Pharos", description: "Atlantic 测试网 / Pharos 主网", icon: "PH" },
] as const satisfies ReadonlyArray<{
  value: ChainFamily;
  label: string;
  description: string;
  icon: string;
}>;

export const SAFE_ENVIRONMENT_OPTIONS = [
  { value: "test", label: "测试合约", shortLabel: "测试" },
  { value: "production", label: "正式合约", shortLabel: "正式" },
] as const satisfies ReadonlyArray<{
  value: SafeEnvironment;
  label: string;
  shortLabel: string;
}>;

const DEFAULT_BTTC_SPENDING_LIMIT_MODULES = {
  production: "0xBCD21535627757363257A3fcbac8a28C5656c201",
  test: "0x16BCa101708E13Ba6e34fd6Fdc772eB16E979206",
} as const satisfies Record<SafeEnvironment, Address>;

/** Safe v1.4.1 deployments used by the BTTC pouch contracts. */
export const bttcSafeContractAddresses = {
  production: {
    safeSingletonAddress: "0x3BdD5a1E25247b1d819eD348501f7303a9b56025",
    safeProxyFactoryAddress: "0x24B30FF11223F79F3A5d9f40676D273614f55d36",
    multiSendAddress: "0xC8146D48033f05bd2d874D265FE5d241ae3439a6",
    multiSendCallOnlyAddress: "0xa9F3D00CD6272a7d2968c50881E1fc6CFC8A8334",
    simulateTxAccessorAddress: "0x2EEbf5016735e8f5C17FE98F3C91A97A2529D68d",
    signMessageLibAddress: "0x2A7337de92ED9d4AED6eC172bD21e07A6bAAfF0e",
    createCallAddress: "0x05243Fa1c2D64eEd46496ef7e13f5451bF5e70bd",
    fallbackHandlerAddress: "0xD0415ED5F5f73897e1Cc1BCc9F52A5e7338a6834",
  },
  test: {
    safeSingletonAddress: "0x19B4052aBfeD5773c8fa426217B2c9e4FDdfba4a",
    safeProxyFactoryAddress: "0xE7bD0b4934d2084fA46743007C8abF0e49902Fe2",
    multiSendAddress: "0xD8300aE6DC2fc710b98Ce84Bbe53Ea3123e60816",
    multiSendCallOnlyAddress: "0x0E6B895124FDCEF91D77fBD4701532e28F6b2e50",
    simulateTxAccessorAddress: "0x31E89a95962c66Ca7918a2EA4B15a7C389453108",
    signMessageLibAddress: "0x8e43e514280F50fc671f9253E809e7F51B5D1a0E",
    createCallAddress: "0x1f386cAD270CeED8C4E69AbC40f27bF839b571E2",
    fallbackHandlerAddress: "0xF03CEDc9a3Ee89BBf7b652845A5f1bD634E6c8cE",
  },
} as const;

/** Safe v1.4.1 deployment on Pharos Atlantic (chain 688689). */
export const pharosSafeContractAddresses = {
  test: {
    safeSingletonAddress: "0xACB3802f058E4B14867BD23A457615Fb5aA67446",
    safeProxyFactoryAddress: "0x0c02642386cDdB928DbE8ce3974e8C90C1FE388a",
    multiSendAddress: "0x29F926ab80003712fB4e4D1719CC90A53EF7677b",
    multiSendCallOnlyAddress: "0xe0ba9E6f923e60D129D618A0b68a65bf4997bF15",
    simulateTxAccessorAddress: "0x7Ab9EBf2Fc10977778F925d309B50c6a21Ef09F8",
    signMessageLibAddress: "0x19B4052aBfeD5773c8fa426217B2c9e4FDdfba4a",
    createCallAddress: "0xE7bD0b4934d2084fA46743007C8abF0e49902Fe2",
    fallbackHandlerAddress: "0xD8300aE6DC2fc710b98Ce84Bbe53Ea3123e60816",
  },
  // TODO: populate after the Pharos mainnet Safe contracts are deployed.
  production: null,
} as const;

const bttcSafeModuleSetupAddresses = {
  production: "0x55E8970771501E0668c1b3A6c82B7E3B002B0D01",
  test: "0x03EB27Ca217b2f991DEBA2645E9742AB793Af06C",
} as const satisfies Record<SafeEnvironment, Address>;

const pharosSafeModuleSetupAddresses = {
  test: "0x23e444dBC3B20Cc813B6990a0a474EA624BA82dD",
  // TODO: populate after the Pharos mainnet pouch contracts are deployed.
  production: null,
} as const;

export const spendingLimitModuleAddresses = {
  bttc: {
    production: getAddress(
      process.env.SPENDING_LIMIT_MODULE_ADDRESS_199_PRODUCTION ??
        process.env.SPENDING_LIMIT_MODULE_ADDRESS_199_PROD ??
        DEFAULT_BTTC_SPENDING_LIMIT_MODULES.production,
    ),
    test: getAddress(
      process.env.SPENDING_LIMIT_MODULE_ADDRESS_199_TEST ??
        process.env.SPENDING_LIMIT_MODULE_ADDRESS_199 ??
        DEFAULT_BTTC_SPENDING_LIMIT_MODULES.test,
    ),
  },
  pharos: {
    test: getAddress(
      process.env.SPENDING_LIMIT_MODULE_ADDRESS_688689_TEST ??
        "0x1f386cAD270CeED8C4E69AbC40f27bF839b571E2",
    ),
    // TODO: populate after the Pharos mainnet pouch contract is deployed.
    production: null,
  },
} as const;

function rpcUrls(value: string | undefined, defaults: string[]) {
  const configured = value
    ?.split(",")
    .map((url) => url.trim())
    .filter(Boolean);
  return configured?.length ? configured : defaults;
}

const bttcMainnetRpcUrls = rpcUrls(process.env.BTTC_MAINNET_RPC_URLS, [
  "https://rpc.bt.io/",
  "https://rpc.bittorrentchain.io/",
]);
const pharosTestnetRpcUrls = rpcUrls(process.env.PHAROS_TESTNET_RPC_URLS, [
  "https://atlantic.dplabs-internal.com",
]);
const pharosMainnetRpcUrls = rpcUrls(process.env.PHAROS_MAINNET_RPC_URLS, [
  "https://rpc.pharos.xyz",
]);

export const bttcMainnet = defineChain({
  id: 199,
  name: "BTTC Mainnet",
  nativeCurrency: { name: "BitTorrent", symbol: "BTT", decimals: 18 },
  rpcUrls: { default: { http: bttcMainnetRpcUrls } },
  blockExplorers: {
    default: { name: "BTTCScan", url: "https://scan.bittorrentchain.io" },
  },
});

export const pharosTestnet = defineChain({
  id: 688_689,
  name: "Pharos Atlantic",
  nativeCurrency: { name: "Pharos", symbol: "PHRS", decimals: 18 },
  rpcUrls: { default: { http: pharosTestnetRpcUrls } },
  blockExplorers: {
    default: { name: "PharosScan", url: "https://atlantic.pharosscan.xyz" },
  },
  testnet: true,
});

export const pharosMainnet = defineChain({
  id: 1_672,
  name: "Pharos Network",
  nativeCurrency: { name: "Pharos", symbol: "PROS", decimals: 18 },
  rpcUrls: { default: { http: pharosMainnetRpcUrls } },
  blockExplorers: {
    default: { name: "PharosScan", url: "https://www.pharosscan.xyz" },
  },
});

const chainConfigs = {
  199: { chain: bttcMainnet, family: "bttc", shortName: "主网", accent: "blue" },
  688689: { chain: pharosTestnet, family: "pharos", shortName: "Atlantic 测试网", accent: "violet" },
  1672: { chain: pharosMainnet, family: "pharos", shortName: "主网", accent: "violet" },
} as const;

export function isChainFamily(value: unknown): value is ChainFamily {
  return value === "bttc" || value === "pharos";
}

export function isSafeEnvironment(value: unknown): value is SafeEnvironment {
  return value === "test" || value === "production";
}

export function getSafeEnvironmentLabel(environment: SafeEnvironment) {
  return environment === "production" ? "正式合约" : "测试合约";
}

export function isSupportedChainId(value: number): value is SupportedChainId {
  return value === 199 || value === 688_689 || value === 1_672;
}

export function getChainIdForSelection(
  family: ChainFamily,
  environment: SafeEnvironment,
): SupportedChainId {
  if (family === "bttc") return 199;
  return environment === "test" ? 688_689 : 1_672;
}

export function getChainFamily(chainId: SupportedChainId): ChainFamily {
  return chainConfigs[chainId].family;
}

export function getChainNativeCurrency(chainId: SupportedChainId) {
  return chainConfigs[chainId].chain.nativeCurrency;
}

export function isChainEnvironmentMatch(
  chainId: SupportedChainId,
  environment: SafeEnvironment,
) {
  return chainId === getChainIdForSelection(getChainFamily(chainId), environment);
}

export function getChainConfig(
  chainId: SupportedChainId,
  environment: SafeEnvironment = DEFAULT_SAFE_ENVIRONMENT,
) {
  if (!isChainEnvironmentMatch(chainId, environment)) {
    throw new Error(`网络 ${chainId} 与合约环境 ${environment} 不匹配。`);
  }

  const base = chainConfigs[chainId];
  const isBttc = base.family === "bttc";
  const pharosSetupAddress = pharosSafeModuleSetupAddresses[environment];

  return {
    ...base,
    environment,
    environmentLabel: getSafeEnvironmentLabel(environment),
    safeContractAddresses: isBttc
      ? bttcSafeContractAddresses[environment]
      : pharosSafeContractAddresses[environment],
    safeModuleSetupAddress: isBttc
      ? getAddress(bttcSafeModuleSetupAddresses[environment])
      : pharosSetupAddress
        ? getAddress(pharosSetupAddress)
        : null,
    allowanceModuleAddress: spendingLimitModuleAddresses[base.family][environment],
  };
}

export function getRpcTransport(chainId: SupportedChainId) {
  const urls = chainConfigs[chainId].chain.rpcUrls.default.http;
  return fallback(
    urls.map((url) => http(url, { batch: true, retryCount: 0, timeout: 7_000 })),
    { retryCount: 0 },
  );
}
