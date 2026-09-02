import {
  createPublicClient,
  formatUnits,
  getAddress,
  isAddress,
  type Address,
} from "viem";
import { allowanceModuleAbi, erc20Abi, safeAbi } from "./abis";
import {
  DEFAULT_SAFE_ENVIRONMENT,
  getChainConfig,
  getChainNativeCurrency,
  getRpcTransport,
  type SafeEnvironment,
  type SupportedChainId,
} from "./chains";
import { getTrackedToken, getTrackedTokens } from "./tokens";
import type {
  AllowanceDelegate,
  InspectionResult,
  SafeTokenBalance,
  TokenAllowance,
} from "./types";

const NATIVE_TOKEN_ADDRESS =
  "0x0000000000000000000000000000000000000000" as Address;
const MAX_UINT96 = (1n << 96n) - 1n;
const DELEGATE_PAGE_SIZE = 100;
const MAX_DELEGATE_PAGES = 25;

export class InspectionError extends Error {
  constructor(
    message: string,
    public readonly status = 500,
  ) {
    super(message);
    this.name = "InspectionError";
  }
}

function displayAmount(value: bigint, decimals: number) {
  const raw = formatUnits(value, decimals);
  const [integer, fraction = ""] = raw.split(".");
  const groupedInteger = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const compactFraction = fraction.slice(0, 6).replace(/0+$/, "");
  return compactFraction ? `${groupedInteger}.${compactFraction}` : groupedInteger;
}

function cleanTokenText(value: string, fallbackValue: string) {
  const cleaned = value.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  return cleaned || fallbackValue;
}

function nextResetTime(lastResetMinute: number, resetTimeMinutes: number) {
  if (resetTimeMinutes === 0 || lastResetMinute === 0) return null;
  return new Date((lastResetMinute + resetTimeMinutes) * 60_000).toISOString();
}

async function withFallback<T>(promise: Promise<T>, fallbackValue: T) {
  try {
    return await promise;
  } catch {
    return fallbackValue;
  }
}

async function getSafeTokenBalances(
  client: ReturnType<typeof createPublicClient>,
  safeAddress: Address,
  chainId: SupportedChainId,
) {
  return Promise.all(
    getTrackedTokens(chainId).map(async (token) => {
      const balance = await withFallback(
        client.readContract({
          address: token.contract,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [safeAddress],
        }),
        0n,
      );

      return {
        tokenAddress: token.contract,
        name: token.name,
        symbol: token.symbol,
        decimals: token.precision,
        balance: balance.toString(),
        formattedBalance: displayAmount(balance, token.precision),
      };
    }),
  );
}

async function getAllDelegates(
  client: ReturnType<typeof createPublicClient>,
  moduleAddress: Address,
  safeAddress: Address,
) {
  const delegates: Address[] = [];
  const seenCursors = new Set<string>();
  let cursor = 0;

  for (let page = 0; page < MAX_DELEGATE_PAGES; page += 1) {
    const [results, next] = await client.readContract({
      address: moduleAddress,
      abi: allowanceModuleAbi,
      functionName: "getDelegates",
      args: [safeAddress, cursor, DELEGATE_PAGE_SIZE],
    });

    delegates.push(...results.map((result) => getAddress(result)));
    if (next === 0) return delegates;

    const cursorKey = next.toString();
    if (seenCursors.has(cursorKey)) {
      throw new InspectionError("限额合约返回了重复的分页游标，查询已停止。", 502);
    }
    seenCursors.add(cursorKey);
    cursor = next;
  }

  throw new InspectionError("限额成员数量超出安全分页上限。", 422);
}

async function getTokenAllowance(
  client: ReturnType<typeof createPublicClient>,
  moduleAddress: Address,
  safeAddress: Address,
  delegateAddress: Address,
  tokenAddress: Address,
  chainId: SupportedChainId,
): Promise<TokenAllowance> {
  const isNative = tokenAddress.toLowerCase() === NATIVE_TOKEN_ADDRESS;
  const trackedToken = getTrackedToken(chainId, tokenAddress);
  const nativeCurrency = getChainNativeCurrency(chainId);

  const allowancePromise = client.readContract({
    address: moduleAddress,
    abi: allowanceModuleAbi,
    functionName: "getTokenAllowance",
    args: [safeAddress, delegateAddress, tokenAddress],
  });

  const balancePromise = isNative
    ? client.getBalance({ address: safeAddress })
    : withFallback(
        client.readContract({
          address: tokenAddress,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [safeAddress],
        }),
        0n,
      );

  const namePromise = isNative
    ? Promise.resolve(nativeCurrency.name)
    : trackedToken
      ? Promise.resolve(trackedToken.fullName)
    : withFallback(
        client.readContract({
          address: tokenAddress,
          abi: erc20Abi,
          functionName: "name",
        }),
        "未知代币",
      );

  const symbolPromise = isNative
    ? Promise.resolve(nativeCurrency.symbol)
    : trackedToken
      ? Promise.resolve(trackedToken.name)
    : withFallback(
        client.readContract({
          address: tokenAddress,
          abi: erc20Abi,
          functionName: "symbol",
        }),
        "TOKEN",
      );

  const decimalsPromise = isNative
    ? Promise.resolve(18)
    : trackedToken
      ? Promise.resolve(trackedToken.precision)
    : withFallback(
        client.readContract({
          address: tokenAddress,
          abi: erc20Abi,
          functionName: "decimals",
        }),
        18,
      );

  const [allowance, safeBalance, name, symbol, decimals] = await Promise.all([
    allowancePromise,
    balancePromise,
    namePromise,
    symbolPromise,
    decimalsPromise,
  ]);

  const [amount, spent, resetTime, lastReset, nonce] = allowance;
  const remaining = amount > spent ? amount - spent : 0n;
  const unlimited = amount === MAX_UINT96;

  return {
    tokenAddress,
    name: cleanTokenText(name, "未知代币"),
    symbol: cleanTokenText(symbol, "TOKEN"),
    decimals,
    isNative,
    amount: amount.toString(),
    spent: spent.toString(),
    remaining: remaining.toString(),
    safeBalance: safeBalance.toString(),
    formattedAmount: displayAmount(amount, decimals),
    formattedSpent: displayAmount(spent, decimals),
    formattedRemaining: displayAmount(remaining, decimals),
    formattedSafeBalance: displayAmount(safeBalance, decimals),
    resetTimeMinutes: Number(resetTime),
    lastResetMinute: Number(lastReset),
    nextResetAt: nextResetTime(Number(lastReset), Number(resetTime)),
    nonce: Number(nonce),
    status: unlimited ? "unlimited" : remaining === 0n ? "exhausted" : "available",
  };
}

async function getDelegateDetails(
  client: ReturnType<typeof createPublicClient>,
  moduleAddress: Address,
  safeAddress: Address,
  delegateAddress: Address,
  ownerSet: Set<string>,
  chainId: SupportedChainId,
): Promise<AllowanceDelegate> {
  const tokenAddresses = await client.readContract({
    address: moduleAddress,
    abi: allowanceModuleAbi,
    functionName: "getTokens",
    args: [safeAddress, delegateAddress],
  });

  const allowances = await Promise.all(
    tokenAddresses.map((tokenAddress) =>
      getTokenAllowance(
        client,
        moduleAddress,
        safeAddress,
        delegateAddress,
        getAddress(tokenAddress),
        chainId,
      ),
    ),
  );

  return {
    address: delegateAddress,
    isOwner: ownerSet.has(delegateAddress.toLowerCase()),
    allowances,
  };
}

export async function inspectSafe(
  rawAddress: string,
  chainId: SupportedChainId,
  environment: SafeEnvironment = DEFAULT_SAFE_ENVIRONMENT,
): Promise<InspectionResult> {
  if (!isAddress(rawAddress, { strict: false })) {
    throw new InspectionError("请输入有效的 EVM 地址。", 400);
  }

  const address = getAddress(rawAddress);
  const config = getChainConfig(chainId, environment);
  if (!config.allowanceModuleAddress) {
    throw new InspectionError("Pharos 正式链荷包合约尚未部署。", 503);
  }
  const allowanceModuleAddress = config.allowanceModuleAddress;
  const client = createPublicClient({
    chain: config.chain,
    transport: getRpcTransport(chainId),
    batch: { multicall: false },
  });

  const [safeCode, moduleCode, blockNumber, balance] = await Promise.all([
    client.getCode({ address }),
    client.getCode({ address: allowanceModuleAddress }),
    client.getBlockNumber(),
    client.getBalance({ address }),
  ]);

  if (!safeCode || safeCode === "0x") {
    throw new InspectionError("这个地址在所选网络上没有合约代码。", 404);
  }

  let owners: readonly Address[];
  let threshold: bigint;
  let nonce: bigint;
  let version: string;
  let tokenBalances: SafeTokenBalance[];

  try {
    [owners, threshold, nonce, version, tokenBalances] = await Promise.all([
      client.readContract({ address, abi: safeAbi, functionName: "getOwners" }),
      client.readContract({ address, abi: safeAbi, functionName: "getThreshold" }),
      client.readContract({ address, abi: safeAbi, functionName: "nonce" }),
      client.readContract({ address, abi: safeAbi, functionName: "VERSION" }),
      getSafeTokenBalances(client, address, chainId),
    ]);
  } catch {
    throw new InspectionError(
      "这个地址存在合约代码，但无法按 Safe 荷包读取。请检查地址或网络。",
      422,
    );
  }

  const normalizedOwners = owners.map((owner) => getAddress(owner));
  const ownerSet = new Set(normalizedOwners.map((owner) => owner.toLowerCase()));
  const moduleDeployed = Boolean(moduleCode && moduleCode !== "0x");

  let moduleEnabled = false;
  let delegates: AllowanceDelegate[] = [];

  if (moduleDeployed) {
    const [enabled, delegateAddresses] = await Promise.all([
      withFallback(
        client.readContract({
          address,
          abi: safeAbi,
          functionName: "isModuleEnabled",
          args: [allowanceModuleAddress],
        }),
        false,
      ),
      getAllDelegates(client, allowanceModuleAddress, address),
    ]);
    moduleEnabled = enabled;
    delegates = await Promise.all(
      delegateAddresses.map((delegateAddress) =>
        getDelegateDetails(
          client,
          allowanceModuleAddress,
          address,
          delegateAddress,
          ownerSet,
          chainId,
        ),
      ),
    );
  }

  return {
    chain: {
      id: chainId,
      family: config.family,
      name: config.chain.name,
      shortName: config.shortName,
      nativeCurrency: config.chain.nativeCurrency,
      environment: config.environment,
      environmentLabel: config.environmentLabel,
      explorerUrl: config.chain.blockExplorers.default.url,
      blockNumber: blockNumber.toString(),
      checkedAt: new Date().toISOString(),
    },
    safe: {
      address,
      balance: balance.toString(),
      formattedBalance: displayAmount(balance, config.chain.nativeCurrency.decimals),
      tokenBalances,
      owners: normalizedOwners,
      threshold: Number(threshold),
      nonce: nonce.toString(),
      version,
    },
    allowanceModule: {
      address: allowanceModuleAddress,
      deployed: moduleDeployed,
      enabled: moduleEnabled,
      delegates,
    },
  };
}
