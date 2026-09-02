import type { Address } from "viem";
import type { ChainFamily, SafeEnvironment, SupportedChainId } from "./chains";

export type AllowanceStatus = "available" | "exhausted" | "unlimited";

export interface TokenAllowance {
  tokenAddress: Address;
  name: string;
  symbol: string;
  decimals: number;
  isNative: boolean;
  amount: string;
  spent: string;
  remaining: string;
  safeBalance: string;
  formattedAmount: string;
  formattedSpent: string;
  formattedRemaining: string;
  formattedSafeBalance: string;
  resetTimeMinutes: number;
  lastResetMinute: number;
  nextResetAt: string | null;
  nonce: number;
  status: AllowanceStatus;
}

export interface AllowanceDelegate {
  address: Address;
  isOwner: boolean;
  allowances: TokenAllowance[];
}

export interface SafeTokenBalance {
  tokenAddress: Address;
  name: string;
  symbol: string;
  decimals: number;
  balance: string;
  formattedBalance: string;
}

export interface InspectionResult {
  chain: {
    id: SupportedChainId;
    family: ChainFamily;
    name: string;
    shortName: string;
    nativeCurrency: { name: string; symbol: string; decimals: number };
    environment: SafeEnvironment;
    environmentLabel: string;
    explorerUrl: string;
    blockNumber: string;
    checkedAt: string;
  };
  safe: {
    address: Address;
    balance: string;
    formattedBalance: string;
    tokenBalances: SafeTokenBalance[];
    owners: Address[];
    threshold: number;
    nonce: string;
    version: string;
  };
  allowanceModule: {
    address: Address;
    deployed: boolean;
    enabled: boolean;
    delegates: AllowanceDelegate[];
  };
}
