import { parseAbi } from "viem";

export const safeAbi = parseAbi([
  "function getOwners() view returns (address[])",
  "function getThreshold() view returns (uint256)",
  "function nonce() view returns (uint256)",
  "function VERSION() view returns (string)",
  "function isModuleEnabled(address module) view returns (bool)",
]);

export const allowanceModuleAbi = parseAbi([
  "function getDelegates(address safe, uint48 start, uint8 pageSize) view returns (address[] results, uint48 next)",
  "function getTokens(address safe, address delegate) view returns (address[])",
  "function getTokenAllowance(address safe, address delegate, address token) view returns (uint256[5])",
]);

export const erc20Abi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address account) view returns (uint256)",
]);
