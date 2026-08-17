import { getAddress, type Address } from "viem";
import type { SupportedChainId } from "./chains";

export interface TrackedTokenConfig {
  code: string;
  name: string;
  symbol: string;
  fullName: string;
  contract: Address;
  precision: number;
  icon: string;
}

const trackedTokens = {
  199: [
    {
      code: "BTTUSDT_t",
      name: "USDT_t",
      symbol: "USDT",
      fullName: "CPcash Peg Tron USDT",
      contract: getAddress("0x0000000e2605a3ec27c914db851010938aaa6dea"),
      precision: 18,
      icon: "/tokens/usdt-t.svg",
    },
    {
      code: "BTTUSDT_b",
      name: "USDT_b",
      symbol: "USDT",
      fullName: "CPcash Peg Binance USDT",
      contract: getAddress("0xde8ec37078f6937be2063daa0851448657d71c21"),
      precision: 18,
      icon: "/tokens/usdt-b.svg",
    },
    {
      code: "BTTUSDT_e",
      name: "USDT_e",
      symbol: "USDT",
      fullName: "CPcash Peg Ethereum USDT",
      contract: getAddress("0x1b4b51597afa971f7211bdeec5e00a0fd9900b79"),
      precision: 18,
      icon: "/tokens/usdt-e.svg",
    },
  ],
} satisfies Record<SupportedChainId, TrackedTokenConfig[]>;

export function getTrackedTokens(chainId: SupportedChainId) {
  return trackedTokens[chainId];
}

export function getTrackedToken(chainId: SupportedChainId, address: string) {
  const normalizedAddress = address.toLowerCase();
  return trackedTokens[chainId].find(
    (token) => token.contract.toLowerCase() === normalizedAddress,
  );
}
