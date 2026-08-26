import {
  defineChain,
  fallback,
  getAddress,
  http,
  type Address,
} from "viem";

export type SupportedChainId = 199;

export type SafeEnvironment = "test" | "production";

export const DEFAULT_SAFE_ENVIRONMENT: SafeEnvironment = "test";

export const SAFE_ENVIRONMENT_OPTIONS = [
  { value: "test", label: "测试合约", shortLabel: "测试" },
  { value: "production", label: "正式合约", shortLabel: "正式" },
] as const satisfies ReadonlyArray<{
  value: SafeEnvironment;
  label: string;
  shortLabel: string;
}>;

const DEFAULT_SPENDING_LIMIT_MODULES = {
  production: "0xBCD21535627757363257A3fcbac8a28C5656c201",
  test: "0x16BCa101708E13Ba6e34fd6Fdc772eB16E979206",
} as const satisfies Record<SafeEnvironment, Address>;

/** Safe 合约地址沿用 cpcash-vue 的 199 链配置。查看 Safe 本身时 ABI 相同，
 * 这里保留完整配置，便于后续需要校验部署版本或扩展写入能力时复用。 */
export const safeContractAddresses = {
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

export const safeModuleSetupAddresses = {
  production: "0x55E8970771501E0668c1b3A6c82B7E3B002B0D01",
  test: "0x03EB27Ca217b2f991DEBA2645E9742AB793Af06C",
} as const satisfies Record<SafeEnvironment, Address>;

export const spendingLimitModuleAddresses = {
  production: getAddress(
    process.env.SPENDING_LIMIT_MODULE_ADDRESS_199_PRODUCTION ??
      process.env.SPENDING_LIMIT_MODULE_ADDRESS_199_PROD ??
      DEFAULT_SPENDING_LIMIT_MODULES.production,
  ),
  test: getAddress(
    process.env.SPENDING_LIMIT_MODULE_ADDRESS_199_TEST ??
      // Keep the original variable as a backwards-compatible test override.
      process.env.SPENDING_LIMIT_MODULE_ADDRESS_199 ??
      DEFAULT_SPENDING_LIMIT_MODULES.test,
  ),
} as const satisfies Record<SafeEnvironment, Address>;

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

const chainConfigs = {
  199: {
    chain: bttcMainnet,
    shortName: "主链",
    accent: "blue",
  },
} satisfies Record<
  SupportedChainId,
  {
    chain: typeof bttcMainnet;
    shortName: string;
    accent: string;
  }
>;

export function isSafeEnvironment(value: unknown): value is SafeEnvironment {
  return value === "test" || value === "production";
}

export function getSafeEnvironmentLabel(environment: SafeEnvironment) {
  return environment === "production" ? "正式合约" : "测试合约";
}

export function isSupportedChainId(value: number): value is SupportedChainId {
  return value === 199;
}

export function getChainConfig(
  chainId: SupportedChainId,
  environment: SafeEnvironment = DEFAULT_SAFE_ENVIRONMENT,
) {
  return {
    ...chainConfigs[chainId],
    environment,
    environmentLabel: getSafeEnvironmentLabel(environment),
    safeContractAddresses: safeContractAddresses[environment],
    safeModuleSetupAddress: getAddress(safeModuleSetupAddresses[environment]),
    allowanceModuleAddress: spendingLimitModuleAddresses[environment],
  };
}

export function getRpcTransport(chainId: SupportedChainId) {
  const urls = chainConfigs[chainId].chain.rpcUrls.default.http;
  return fallback(
    urls.map((url) =>
      http(url, { batch: true, retryCount: 0, timeout: 7_000 }),
    ),
    { retryCount: 0 },
  );
}
