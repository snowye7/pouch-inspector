import type { EIP1193Provider } from "@privy-io/react-auth";
import {
  BaseError,
  bytesToHex,
  createPublicClient,
  createWalletClient,
  custom,
  decodeErrorResult,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  isAddress,
  keccak256,
  parseAbi,
  sha256,
  stringToHex,
  type Abi,
  type AbiFunction,
  type AbiParameter,
  type Address,
  type Chain,
  type Hex,
} from "viem";
import settlementAbiJson from "./settlement-abi.json" with { type: "json" };

export const DEFAULT_SETTLEMENT_ADDRESS = "0x69ACF87CD62aBD02C634a53C90C1A87310f2dD3b";
export const SEND_DEBUG_VALIDITY_MINUTES = 10;

/** Business chain IDs encoded in send.targetChainId and release.deposit.sourceChainId. */
export const settlementChainOptions = [
  { name: "eth", id: 1 },
  { name: "eth_test", id: 11_155_111 },
  { name: "tron", id: 728_126_428 },
  { name: "tron_test", id: 3_448_148_188 },
  { name: "bsc", id: 56 },
  { name: "bsc_test", id: 97 },
  { name: "btt", id: 199 },
  { name: "btt_test", id: 1029 },
  { name: "pros", id: 1672 },
  { name: "pros_test", id: 688_689 },
] as const;

export function getSettlementChainOption(value: string) {
  const id = value.trim();
  // Existing tab drafts contain the numeric field value, possibly with leading zeroes.
  if (!/^\d+$/.test(id)) return undefined;
  return settlementChainOptions.find((chain) => chain.id === Number(id));
}

const settlementAbi = settlementAbiJson as Abi;
const tokenAbi = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
  "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
]);
const businessMethods = new Set(["send", "release", "refund", "confirmDelivery"]);
const base58Alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

type OperationGroup = "合约查询" | "用户与金库" | "合约管理与升级" | "ERC-20 授权与余额";
type FormValues = Record<string, string>;
type TransferIdEncoding = "business" | "release";

interface SettlementOperation {
  id: string;
  abi: Abi;
  method: AbiFunction;
  group: OperationGroup;
  isRead: boolean;
  isToken: boolean;
}

interface SettlementField {
  key: string;
  name: string;
  type: string;
  group?: string;
  chainLabel?: string;
  transferIdEncoding?: TransferIdEncoding;
  allowTron: boolean;
}

/** ABI is the source of truth so every callable method is exposed, including read-only methods. */
function operationsFromAbi(abi: Abi, isToken: boolean): SettlementOperation[] {
  return abi.filter((entry) => entry.type === "function").map((method) => {
    const isRead = method.stateMutability === "view" || method.stateMutability === "pure";
    const group = isToken ? "ERC-20 授权与余额" : isRead ? "合约查询"
      : businessMethods.has(method.name) ? "用户与金库" : "合约管理与升级";
    return { id: isToken ? `erc20.${method.name}` : method.name, abi, method, group, isRead, isToken };
  });
}

export const settlementOperations = [
  ...operationsFromAbi(settlementAbi, false),
  ...operationsFromAbi(tokenAbi, true),
];

export function getSettlementOperation(id: string) {
  return settlementOperations.find((operation) => operation.id === id);
}

function isAutomaticTokenArgument(operation: SettlementOperation, name: string | undefined) {
  return operation.isToken && (name === "account" || name === "owner" || name === "spender");
}

function isTronDestination(operation: SettlementOperation, name: string | undefined) {
  return operation.id === "send" && (name === "targetToken" || name === "receiver");
}

function chainFieldLabel(name: string | undefined) {
  if (name === "targetChainId") return "目标链";
  if (name === "sourceChainId") return "来源链";
}

function transferIdEncoding(operation: SettlementOperation, input: AbiParameter): TransferIdEncoding | undefined {
  if (input.name !== "transferId" || input.type !== "bytes32") return undefined;
  return operation.id === "release" || operation.id === "released" ? "release" : "business";
}

export function encodeSettlementTransferId(value: string, encoding: TransferIdEncoding): Hex {
  const trimmed = value.trim();
  if (!trimmed) throw new Error("请填写 transferId。");
  if (/^0x[0-9a-f]{64}$/i.test(trimmed)) return `0x${trimmed.slice(2)}`;
  if (/^0x/i.test(trimmed)) throw new Error("transferId 的 bytes32 格式为 0x 加 64 位十六进制字符。");
  // XBlock persists release IDs as exactly 32 ASCII bytes. Quotes hash the UTF-8 business ID as typed.
  if (encoding === "release" && /^XBLOCK-\d{25}$/.test(value)) return stringToHex(value);
  return keccak256(stringToHex(value));
}

export function getSettlementFields(operation: SettlementOperation): SettlementField[] {
  const fields = operation.method.inputs.flatMap((input, index): SettlementField[] => {
    if (isAutomaticTokenArgument(operation, input.name)) return [];
    if ("components" in input) {
      return input.components.map((component, componentIndex) => ({
        key: `${index}.${componentIndex}`,
        name: component.name || String(componentIndex + 1),
        type: component.type,
        group: input.name,
        chainLabel: chainFieldLabel(component.name),
        allowTron: false,
      }));
    }
    return [{
      key: String(index), name: input.name || String(index + 1), type: input.type,
      chainLabel: chainFieldLabel(input.name),
      transferIdEncoding: transferIdEncoding(operation, input),
      allowTron: isTronDestination(operation, input.name),
    }];
  });
  if (operation.method.stateMutability === "payable") {
    fields.push({ key: "value", name: "随交易发送的原生币（wei）", type: "uint256", allowTron: false });
  }
  return fields;
}

/** Fill only the unsigned debug defaults; chain, recipient, token and amounts stay user-supplied. */
export function fillSendDebugFields(operation: SettlementOperation, values: FormValues, now = Date.now()): FormValues {
  if (operation.id !== "send") return {};
  const randomHex = (size: number) => bytesToHex(globalThis.crypto.getRandomValues(new Uint8Array(size)));
  const defaults: Partial<Record<string, () => string>> = {
    transferId: () => randomHex(32),
    proof: () => randomHex(65),
    validUntil: () => String(Math.floor(now / 1000) + SEND_DEBUG_VALIDITY_MINUTES * 60),
    deliveryType: () => "0",
  };
  return Object.fromEntries(getSettlementFields(operation).flatMap(({ name, key }) => {
    const generate = defaults[name];
    return generate && !values[key]?.trim() ? [[key, generate()]] : [];
  }));
}

/** TRON Base58Check is 0x41 + 20 ABI bytes + four bytes of double-SHA-256 checksum. */
function tronAddress(input: string, name: string): Address | undefined {
  const hexMatch = /^(?:0x)?41([0-9a-f]{40})$/i.exec(input);
  if (hexMatch) return getAddress(`0x${hexMatch[1].toLowerCase()}`);
  if (!input.startsWith("T")) return undefined;
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(input)) {
    throw new Error(`${name} 的 TRON 地址格式不正确。`);
  }
  let decoded = 0n;
  for (const character of input) decoded = decoded * 58n + BigInt(base58Alphabet.indexOf(character));
  const hex = decoded.toString(16);
  const payload = `0x${hex.slice(0, 42)}` as Hex;
  if (hex.length !== 50 || !hex.startsWith("41") || hex.slice(42) !== sha256(sha256(payload)).slice(2, 10)) {
    throw new Error(`${name} 的 TRON 地址校验失败。`);
  }
  return getAddress(`0x${hex.slice(2, 42)}`);
}

function parseAddress(value: string, name: string, allowTron = false): Address {
  const normalized = allowTron ? tronAddress(value, name) : undefined;
  if (normalized) return normalized;
  const body = value.slice(2);
  const address = body === body.toUpperCase() ? `0x${body.toLowerCase()}` : value;
  if (!value.startsWith("0x") || !isAddress(address)) {
    throw new Error(`${name} 请填写有效的${allowTron ? " EVM 或 TRON" : " EVM"} 地址。`);
  }
  return getAddress(address);
}

function parseParameter(input: AbiParameter, raw: string, allowTron = false): unknown {
  const value = raw.trim();
  const name = input.name || input.type;
  const chainLabel = chainFieldLabel(input.name);
  if (chainLabel) {
    const chain = getSettlementChainOption(value);
    if (!chain) throw new Error(`请选择${chainLabel}。`);
    return BigInt(chain.id);
  }
  if (input.type === "address") return parseAddress(value, name, allowTron);
  if (input.type === "address[]") {
    const addresses = value.split(/[\s,]+/).filter(Boolean);
    if (!addresses.length) throw new Error(`${name} 至少需要一个地址。`);
    return addresses.map((address) => parseAddress(address, name));
  }
  if (input.type === "bool") {
    if (value !== "true" && value !== "false") throw new Error(`${name} 请选择 true 或 false。`);
    return value === "true";
  }
  if (/^uint\d+$/.test(input.type)) {
    const width = BigInt(input.type.slice(4));
    if (!/^\d+$/.test(value) || BigInt(value) >= (1n << width)) {
      throw new Error(`${name} 必须是 ${input.type} 范围内的十进制整数。`);
    }
    return BigInt(value);
  }
  if (input.type === "bytes" || /^bytes\d+$/.test(input.type)) {
    const width = Number(input.type.slice(5));
    if (!/^0x(?:[\da-f]{2})*$/i.test(value) || (width > 0 && value.length !== 2 + width * 2)) {
      throw new Error(`${name} 请填写符合 ${input.type} 的 0x 十六进制值。`);
    }
    return `0x${value.slice(2)}`;
  }
  throw new Error(`暂不支持参数类型 ${input.type}。`);
}

/** ERC-20 shortcuts use the connected account and the selected settlement contract as spender. */
export function buildSettlementCall(
  operation: SettlementOperation,
  form: { settlementAddress: string; tokenAddress: string; values: FormValues },
  account: Address,
) {
  const settlement = parseAddress(form.settlementAddress.trim(), "结算合约地址");
  const to = operation.isToken ? parseAddress(form.tokenAddress.trim(), "ERC-20 合约地址") : settlement;
  const args = operation.method.inputs.map((input, index) => {
    if (isAutomaticTokenArgument(operation, input.name)) {
      return input.name === "spender" ? settlement : account;
    }
    if ("components" in input) {
      return input.components.map((component, componentIndex) =>
        parseParameter(component, form.values[`${index}.${componentIndex}`] ?? ""));
    }
    const value = form.values[String(index)] ?? "";
    const idEncoding = transferIdEncoding(operation, input);
    return idEncoding
      ? encodeSettlementTransferId(value, idEncoding)
      : parseParameter(input, value, isTronDestination(operation, input.name));
  });
  const value = operation.method.stateMutability === "payable"
    ? parseParameter({ type: "uint256", name: "随交易发送的原生币" }, form.values.value ?? "0") as bigint
    : undefined;
  const data = encodeFunctionData({ abi: operation.abi, functionName: operation.method.name, args });
  return { to, data, value };
}

export function decodeSettlementResult(operation: SettlementOperation, data: Hex) {
  const outputs = operation.method.outputs;
  if (!outputs.length) return {};
  const result = decodeFunctionResult({ abi: operation.abi, functionName: operation.method.name, data });
  const values = outputs.length === 1 ? [result] : result as readonly unknown[];
  return Object.fromEntries(outputs.map((output, index) => [output.name || `返回值 ${index + 1}`, values[index]]));
}

export function settlementErrorMessage(error: unknown, operation: SettlementOperation) {
  let cause = error;
  while (cause instanceof Error) {
    if ("data" in cause && typeof cause.data === "string" && cause.data.startsWith("0x")) {
      try {
        const decoded = decodeErrorResult({ abi: operation.abi, data: cause.data as Hex });
        return decoded.errorName;
      } catch {
        // Some wallet providers attach diagnostic data instead of encoded revert data.
      }
    }
    cause = cause.cause;
  }
  if (error instanceof BaseError) return error.shortMessage;
  return error instanceof Error ? error.message : "合约操作失败。";
}

/** Confirm the provider actually switched to the source chain and still exposes the Privy signer. */
export async function getSettlementClients(chain: Chain, connection: { address: Address; provider: EIP1193Provider }) {
  const transport = custom(connection.provider);
  const reader = createPublicClient({ chain, transport });
  const writer = createWalletClient({ account: connection.address, chain, transport });
  const [walletChainId, addresses] = await Promise.all([reader.getChainId(), writer.getAddresses()]);
  if (walletChainId !== chain.id) throw new Error(`钱包仍在链 ${walletChainId}，请切换到链 ${chain.id}。`);
  if (!addresses.some((address) => address.toLowerCase() === connection.address.toLowerCase())) {
    throw new Error("钱包账户已变化，请重新连接。");
  }
  return { reader, writer };
}
