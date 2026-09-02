"use client";

import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Gauge,
  KeyRound,
  LoaderCircle,
  LogOut,
  Pencil,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  Users,
  Wallet,
  WalletCards,
  XCircle,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { formatUnits, getAddress, isAddress, parseUnits, zeroAddress, type Address, type Hash } from "viem";
import { useWalletConnection } from "@/components/providers";
import { toast } from "@/components/ui/sonner";
import {
  CHAIN_FAMILY_OPTIONS,
  DEFAULT_CHAIN_ID,
  DEFAULT_SAFE_ENVIRONMENT,
  getChainConfig,
  getChainFamily,
  getChainIdForSelection,
  isChainEnvironmentMatch,
  isSafeEnvironment,
  isSupportedChainId,
  SAFE_ENVIRONMENT_OPTIONS,
  type ChainFamily,
  type SafeEnvironment,
  type SupportedChainId,
} from "@/lib/chains";
import { SafeContract } from "@/lib/safe-contract";
import { getTrackedToken, getTrackedTokens } from "@/lib/tokens";
import type {
  AllowanceDelegate,
  InspectionResult,
  SafeTokenBalance,
  TokenAllowance,
} from "@/lib/types";

interface InspectorProps {
  initialAddress: string;
  initialChainId?: SupportedChainId;
  initialEnvironment?: SafeEnvironment;
}

interface RecentSearch {
  address: string;
  chainId: SupportedChainId;
  environment: SafeEnvironment;
}

type EditorState =
  | { kind: "owner" }
  | { kind: "delegate" }
  | {
      kind: "allowance";
      delegate: Address;
      mode: "create" | "amount" | "reset";
      allowance?: TokenAllowance;
    }
  | null;

type AllowanceSubmission =
  | {
      mode: "create";
      delegateAddress: Address;
      tokenAddress: Address;
      amount: string;
      decimals: number;
      resetTimeMinutes: number;
    }
  | {
      mode: "amount";
      delegateAddress: Address;
      tokenAddress: Address;
      amount: string;
      decimals: number;
    }
  | {
      mode: "reset";
      delegateAddress: Address;
      tokenAddress: Address;
      resetTimeMinutes: number;
    };

type ContractAction = (contract: SafeContract) => Promise<Hash | undefined>;

type TransferState =
  | { kind: "owner"; balances: SafeTokenBalance[] }
  | { kind: "delegate"; allowance: TokenAllowance }
  | null;

interface TransferSubmission {
  kind: "owner" | "delegate";
  tokenAddress: Address;
  recipientAddress: Address;
  amount: string;
  decimals: number;
}

const RECENT_SEARCHES_KEY = "pouch-inspector-recent";
const COMPACT_AMOUNT_FORMATTER = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});

function shortAddress(address: string, start = 8, end = 6) {
  return `${address.slice(0, start)}…${address.slice(-end)}`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

function formatTimestamp(value: string) {
  return Math.floor(new Date(value).getTime() / 1_000);
}

function formatPeriod(minutes: number) {
  if (minutes === 0) return "永不自动重置";
  if (minutes % 43_200 === 0) return `${minutes / 43_200} 个月`;
  if (minutes % 10_080 === 0) return `${minutes / 10_080} 周`;
  if (minutes % 1_440 === 0) return `${minutes / 1_440} 天`;
  if (minutes % 60 === 0) return `${minutes / 60} 小时`;
  return `${minutes} 分钟`;
}

function compactDisplayAmount(value: string) {
  const numericValue = Number(value.replaceAll(",", ""));

  if (!Number.isFinite(numericValue) || Math.abs(numericValue) < 1_000_000) {
    return value;
  }

  if (Math.abs(numericValue) >= 1_000_000_000_000_000) {
    return numericValue.toExponential(2);
  }

  return COMPACT_AMOUNT_FORMATTER.format(numericValue);
}

function AmountValue({ value }: { value: string }) {
  const displayValue = compactDisplayAmount(value);

  return (
    <strong className="amount-value" title={value} aria-label={value}>
      {displayValue}
    </strong>
  );
}

function allowancePercentage(allowance: TokenAllowance) {
  const amount = BigInt(allowance.amount);
  if (amount === 0n) return 0;
  const spent = BigInt(allowance.spent);
  const basisPoints = (spent * 10_000n) / amount;
  return Math.min(100, Number(basisPoints) / 100);
}

function avatarHue(address: string) {
  return Number.parseInt(address.slice(2, 8), 16) % 360;
}

function friendlyContractError(error: unknown) {
  const errorObject = typeof error === "object" && error !== null
    ? error as { message?: string; shortMessage?: string }
    : undefined;
  const message = errorObject?.shortMessage ?? errorObject?.message ?? String(error);
  const normalizedMessage = message.toLowerCase();

  if (
    normalizedMessage.includes("user rejected") ||
    normalizedMessage.includes("request rejected") ||
    normalizedMessage.includes("user denied")
  ) {
    return "你已取消钱包操作，未发送任何交易。";
  }

  return message || "链上操作失败，请重试。";
}

function CopyButton({ value, label = "复制" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1_500);
  }

  return (
    <button className="icon-button" type="button" onClick={copy} aria-label={label}>
      {copied ? <Check size={15} /> : <Copy size={15} />}
    </button>
  );
}

function AddressLink({ address, explorer }: { address: string; explorer: string }) {
  return (
    <div className="address-actions">
      <span className="mono address-full">{address}</span>
      <span className="mono address-short">{shortAddress(address)}</span>
      <CopyButton value={address} />
      <a
        className="icon-button"
        href={`${explorer}/address/${address}`}
        target="_blank"
        rel="noreferrer"
        aria-label="在区块浏览器打开"
      >
        <ArrowUpRight size={15} />
      </a>
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  detail,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  detail?: string;
}) {
  return (
    <div className="metric-card">
      <div className="metric-icon">{icon}</div>
      <div>
        <p className="metric-label">{label}</p>
        <div className="metric-value">{value}</div>
        {detail && <p className="metric-detail">{detail}</p>}
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <section className="loading-panel" aria-live="polite">
      <div className="loading-orbit">
        <LoaderCircle size={24} />
      </div>
      <div>
        <h2>正在读取链上状态</h2>
      </div>
      <div className="loading-lines" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </section>
  );
}

function WalletButton() {
  const wallet = useWalletConnection();

  if (!wallet.configured) {
    return (
      <span className="wallet-config-warning" title="缺少 NEXT_PUBLIC_PRIVY_APP_ID">
        钱包未配置
      </span>
    );
  }

  if (!wallet.ready) {
    return <button className="wallet-button" type="button" disabled><LoaderCircle className="spin" size={15} />初始化</button>;
  }

  return wallet.authenticated && wallet.address ? (
    <div className="wallet-session">
      <span className="mono">{shortAddress(wallet.address, 6, 4)}</span>
      <button type="button" onClick={() => void wallet.logout()} aria-label="退出">
        <LogOut size={15} />
      </button>
    </div>
  ) : (
    <button className="wallet-button" type="button" onClick={wallet.login}>
      <Wallet size={16} /> 钱包登录
    </button>
  );
}

function ManagementDialog({
  editor,
  chainId,
  busy,
  onClose,
  onSubmitAddress,
  onSubmitAllowance,
}: {
  editor: Exclude<EditorState, null>;
  chainId: SupportedChainId;
  busy: boolean;
  onClose: () => void;
  onSubmitAddress: (address: Address) => void;
  onSubmitAllowance: (options: AllowanceSubmission) => void;
}) {
  const existingAllowance = editor.kind === "allowance" ? editor.allowance : undefined;
  const allowanceMode = editor.kind === "allowance" ? editor.mode : "create";
  const trackedTokens = getTrackedTokens(chainId);
  const initialToken = existingAllowance?.tokenAddress ?? trackedTokens[0]?.contract;
  const [addressValue, setAddressValue] = useState("");
  const [tokenAddress, setTokenAddress] = useState<Address | undefined>(initialToken);
  const [tokenMenuOpen, setTokenMenuOpen] = useState(false);
  const [amount, setAmount] = useState(
    existingAllowance ? formatUnits(BigInt(existingAllowance.amount), existingAllowance.decimals) : "100",
  );
  const [resetMinutes, setResetMinutes] = useState(
    String(existingAllowance?.resetTimeMinutes ?? 1_440),
  );
  const [validationError, setValidationError] = useState("");

  const tokenOptions = useMemo(() => {
    const options = trackedTokens.map((token) => ({
      address: token.contract,
      name: token.name,
      decimals: token.precision,
    }));
    if (existingAllowance && !options.some((option) => option.address.toLowerCase() === existingAllowance.tokenAddress.toLowerCase())) {
      options.unshift({
        address: existingAllowance.tokenAddress,
        name: existingAllowance.symbol,
        decimals: existingAllowance.decimals,
      });
    }
    return options;
  }, [existingAllowance, trackedTokens]);
  const selectedToken = tokenOptions.find(
    (option) => option.address.toLowerCase() === tokenAddress?.toLowerCase(),
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError("");

    if (editor.kind === "owner" || editor.kind === "delegate") {
      if (!isAddress(addressValue, { strict: false })) {
        setValidationError("请输入有效的 EVM 地址。");
        return;
      }
      onSubmitAddress(getAddress(addressValue));
      return;
    }

    if (!tokenAddress) {
      setValidationError("请选择代币。");
      return;
    }
    const token = tokenOptions.find((option) => option.address.toLowerCase() === tokenAddress.toLowerCase());
    if (!token) return;
    if (allowanceMode === "create" || allowanceMode === "amount") {
      if (!amount.trim() || !/^\d+(?:\.\d+)?$/.test(amount.trim())) {
        setValidationError("请输入有效的非负限额。");
        return;
      }
    }
    const parsedMinutes = Number(resetMinutes);
    if (
      (allowanceMode === "create" || allowanceMode === "reset") &&
      (!Number.isInteger(parsedMinutes) || parsedMinutes < 0)
    ) {
      setValidationError("重置周期必须是非负整数分钟数。");
      return;
    }

    const target = { delegateAddress: editor.delegate, tokenAddress };
    if (allowanceMode === "amount") {
      onSubmitAllowance({
        ...target,
        mode: "amount",
        amount: amount.trim(),
        decimals: token.decimals,
      });
    } else if (allowanceMode === "reset") {
      onSubmitAllowance({ ...target, mode: "reset", resetTimeMinutes: parsedMinutes });
    } else {
      onSubmitAllowance({
        ...target,
        mode: "create",
        amount: amount.trim(),
        decimals: token.decimals,
        resetTimeMinutes: parsedMinutes,
      });
    }
  }

  const title = editor.kind === "owner"
    ? "添加荷包拥有者"
    : editor.kind === "delegate"
      ? "添加限额成员"
      : allowanceMode === "amount"
        ? "修改成员限额"
        : allowanceMode === "reset"
          ? "修改重置周期"
          : "配置成员限额";

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.currentTarget === event.target && !busy) onClose();
    }}>
      <section className="management-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <header>
          <div>
            <span>链上操作</span>
            <h2 id="dialog-title">{title}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} disabled={busy} aria-label="关闭">
            <XCircle size={18} />
          </button>
        </header>
        <form onSubmit={submit}>
          <fieldset disabled={busy}>
            {editor.kind === "owner" || editor.kind === "delegate" ? (
              <label>
                <span>{editor.kind === "owner" ? "新拥有者地址" : "成员地址"}</span>
                <input
                  autoFocus
                  value={addressValue}
                  onChange={(event) => setAddressValue(event.target.value)}
                  placeholder="0x…"
                  className="mono"
                />
              </label>
            ) : (
              <>
                <label>
                  <span>代币</span>
                  <div
                    className="token-select"
                    onBlur={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget)) setTokenMenuOpen(false);
                    }}
                  >
                    <button
                      type="button"
                      className="token-select-trigger"
                      aria-haspopup="listbox"
                      aria-expanded={tokenMenuOpen}
                      disabled={Boolean(existingAllowance)}
                      onClick={() => setTokenMenuOpen((open) => !open)}
                    >
                      <span className="token-select-value">
                        <strong>{selectedToken?.name ?? "选择代币"}</strong>
                        {selectedToken ? <small className="mono">{shortAddress(selectedToken.address, 8, 6)}</small> : null}
                      </span>
                      <ChevronDown className={tokenMenuOpen ? "open" : ""} size={18} />
                    </button>
                    {tokenMenuOpen ? (
                      <div className="token-select-menu" role="listbox" aria-label="代币列表">
                        {tokenOptions.map((option) => {
                          const selected = option.address.toLowerCase() === tokenAddress?.toLowerCase();
                          return (
                            <button
                              key={option.address}
                              type="button"
                              role="option"
                              aria-selected={selected}
                              onClick={() => {
                                setTokenAddress(option.address);
                                setTokenMenuOpen(false);
                              }}
                            >
                              <span>
                                <strong>{option.name}</strong>
                                <small className="mono">{option.address}</small>
                              </span>
                              {selected ? <Check size={16} /> : null}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                </label>
                <div className={allowanceMode === "create" ? "dialog-field-grid" : "dialog-single-field"}>
                  {allowanceMode !== "reset" ? (
                    <label>
                      <span>限额数量</span>
                      <input
                        autoFocus
                        inputMode="decimal"
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                        placeholder="0.00"
                      />
                    </label>
                  ) : null}
                  {allowanceMode !== "amount" ? (
                    <label>
                      <span>重置周期（分钟）</span>
                      <input
                        autoFocus={allowanceMode === "reset"}
                        inputMode="numeric"
                        value={resetMinutes}
                        onChange={(event) => setResetMinutes(event.target.value)}
                        placeholder="1440"
                      />
                    </label>
                  ) : null}
                </div>
                {allowanceMode === "amount" && existingAllowance ? (
                  <div className="preserved-setting">
                    <span>重置周期保持不变</span>
                    <strong>{formatPeriod(existingAllowance.resetTimeMinutes)}</strong>
                  </div>
                ) : null}
                {allowanceMode === "reset" && existingAllowance ? (
                  <div className="preserved-setting">
                    <span>限额保持不变</span>
                    <strong>{existingAllowance.formattedAmount} {existingAllowance.symbol}</strong>
                  </div>
                ) : null}
                {allowanceMode !== "amount" ? (
                  <p className="dialog-hint">
                    0 分钟表示永不自动恢复已使用额度；1 天为 1440 分钟。
                  </p>
                ) : null}
              </>
            )}
          </fieldset>
          {validationError ? <p className="dialog-error">{validationError}</p> : null}
          <footer>
            <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>取消</button>
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={16} /> : null}
              {busy ? "等待钱包与链上确认" : "确认操作"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function TransferDialog({
  transfer,
  chainId,
  busy,
  onClose,
  onSubmit,
}: {
  transfer: Exclude<TransferState, null>;
  chainId: SupportedChainId;
  busy: boolean;
  onClose: () => void;
  onSubmit: (submission: TransferSubmission) => void;
}) {
  const choices = useMemo(() => {
    if (transfer.kind === "delegate") {
      const allowance = transfer.allowance;
      return [{
        address: allowance.tokenAddress,
        name: getTrackedToken(chainId, allowance.tokenAddress)?.name ?? allowance.symbol,
        decimals: allowance.decimals,
        available: BigInt(allowance.remaining),
        formattedAvailable: allowance.formattedRemaining,
      }];
    }
    return transfer.balances.map((balance) => ({
      address: balance.tokenAddress,
      name: getTrackedToken(chainId, balance.tokenAddress)?.name ?? balance.symbol,
      decimals: balance.decimals,
      available: BigInt(balance.balance),
      formattedAvailable: balance.formattedBalance,
    }));
  }, [chainId, transfer]);
  const [tokenAddress, setTokenAddress] = useState<Address | undefined>(choices[0]?.address);
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [validationError, setValidationError] = useState("");
  const selectedToken = choices.find(
    (choice) => choice.address.toLowerCase() === tokenAddress?.toLowerCase(),
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError("");
    if (!selectedToken) {
      setValidationError("请选择转账代币。");
      return;
    }
    if (!isAddress(recipient, { strict: false })) {
      setValidationError("请输入有效的收款地址。");
      return;
    }
    if (getAddress(recipient) === zeroAddress) {
      setValidationError("收款地址不能是零地址。");
      return;
    }
    if (!/^\d+(?:\.\d+)?$/.test(amount.trim())) {
      setValidationError("请输入有效的转账数量。");
      return;
    }
    let parsedAmount: bigint;
    try {
      parsedAmount = parseUnits(amount.trim(), selectedToken.decimals);
    } catch {
      setValidationError(`数量最多支持 ${selectedToken.decimals} 位小数。`);
      return;
    }
    if (parsedAmount <= 0n) {
      setValidationError("转账数量必须大于 0。");
      return;
    }
    if (parsedAmount > selectedToken.available) {
      setValidationError(transfer.kind === "delegate" ? "转账数量超过可用限额。" : "转账数量超过荷包余额。");
      return;
    }

    onSubmit({
      kind: transfer.kind,
      tokenAddress: selectedToken.address,
      recipientAddress: getAddress(recipient),
      amount: amount.trim(),
      decimals: selectedToken.decimals,
    });
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.currentTarget === event.target && !busy) onClose();
    }}>
      <section className="management-dialog transfer-dialog" role="dialog" aria-modal="true" aria-labelledby="transfer-dialog-title">
        <header>
          <div>
            <span>{transfer.kind === "owner" ? "Safe Owner" : "Allowance Delegate"}</span>
            <h2 id="transfer-dialog-title">{transfer.kind === "owner" ? "从荷包转账" : "使用限额转账"}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} disabled={busy} aria-label="关闭">
            <XCircle size={18} />
          </button>
        </header>
        <form onSubmit={submit}>
          <fieldset disabled={busy}>
            <div className="transfer-token-field">
              <span>选择代币</span>
              <div className="transfer-token-list" role="radiogroup" aria-label="选择转账代币">
                {choices.map((choice) => {
                  const selected = choice.address.toLowerCase() === tokenAddress?.toLowerCase();
                  const token = getTrackedToken(chainId, choice.address);
                  return (
                    <button
                      key={choice.address}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={selected ? "selected" : ""}
                      onClick={() => setTokenAddress(choice.address)}
                    >
                      {token ? <Image src={token.icon} alt="" width={28} height={28} /> : null}
                      <span><strong>{choice.name}</strong><small>可用 {choice.formattedAvailable}</small></span>
                      {selected ? <Check size={15} /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
            <label>
              <span>收款地址</span>
              <input
                autoFocus
                className="mono"
                value={recipient}
                onChange={(event) => setRecipient(event.target.value)}
                placeholder="0x…"
                spellCheck={false}
              />
            </label>
            <label>
              <span>转账数量</span>
              <div className="amount-input-wrap">
                <input
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0.00"
                />
                <button type="button" onClick={() => {
                  if (selectedToken) setAmount(formatUnits(selectedToken.available, selectedToken.decimals));
                }}>全部</button>
              </div>
            </label>
          </fieldset>
          {validationError ? <p className="dialog-error">{validationError}</p> : null}
          <footer>
            <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>取消</button>
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={16} /> : <Send size={16} />}
              {busy ? "等待链上确认" : "确认转账"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}

function TrackedBalance({
  balance,
  chainId,
}: {
  balance: SafeTokenBalance;
  chainId: SupportedChainId;
}) {
  const token = getTrackedToken(chainId, balance.tokenAddress);
  if (!token) return null;

  return (
    <div className="tracked-balance" title={token.fullName}>
      <Image src={token.icon} alt="" width={38} height={38} />
      <span>{token.name}</span>
      <strong className="mono">{balance.formattedBalance}</strong>
    </div>
  );
}

function AllowanceRow({
  allowance,
  explorer,
  chainId,
  canManage,
  canTransfer,
  transferBusy,
  onEditAmount,
  onEditReset,
  onTransfer,
}: {
  allowance: TokenAllowance;
  explorer: string;
  chainId: SupportedChainId;
  canManage: boolean;
  canTransfer: boolean;
  transferBusy: boolean;
  onEditAmount: () => void;
  onEditReset: () => void;
  onTransfer: () => void;
}) {
  const percentage = allowancePercentage(allowance);
  const trackedToken = getTrackedToken(chainId, allowance.tokenAddress);
  const status = {
    unlimited: { label: "无限额", className: "status-unlimited" },
    exhausted: { label: "已用尽", className: "status-exhausted" },
    available: { label: "可用", className: "status-available" },
  }[allowance.status];

  return (
    <tr>
      <td className="token-cell">
        <div className="token-identity">
          {trackedToken ? (
            <Image className="token-logo" src={trackedToken.icon} alt="" width={42} height={42} />
          ) : (
            <span className="token-mark">{allowance.symbol.slice(0, 1).toUpperCase()}</span>
          )}
          <div>
            <div className="token-title-row">
              <h4>{trackedToken?.name ?? allowance.symbol}</h4>
              <span className={`token-status ${status.className}`}>{status.label}</span>
            </div>
            <p>{trackedToken?.fullName ?? allowance.name}</p>
          </div>
        </div>
        <div className="token-contract">
          {allowance.isNative ? (
            <span>原生 BTT</span>
          ) : (
            <>
              <a href={`${explorer}/address/${allowance.tokenAddress}`} target="_blank" rel="noreferrer">
                {shortAddress(allowance.tokenAddress, 6, 4)}
              </a>
              <CopyButton value={allowance.tokenAddress} label="复制代币地址" />
            </>
          )}
        </div>
        <details className="table-raw-details">
          <summary>原始值 <ChevronDown size={14} /></summary>
          <div>
            <span>额度</span>
            <code>{allowance.amount}</code>
          </div>
          <div>
            <span>已使用</span>
            <code>{allowance.spent}</code>
          </div>
        </details>
      </td>
      <td className="numeric-cell"><AmountValue value={allowance.formattedSafeBalance} /></td>
      <td className="numeric-cell">
        <div className="editable-value">
          <AmountValue value={allowance.status === "unlimited" ? "不限" : allowance.formattedAmount} />
          <button type="button" onClick={onEditAmount} disabled={!canManage} aria-label="修改限额">
            <Pencil size={13} />
          </button>
        </div>
      </td>
      <td className="numeric-cell usage-cell">
        <AmountValue value={allowance.formattedSpent} />
        <div className="usage-track" aria-label={`已使用 ${percentage.toFixed(2)}%`}>
          <span style={{ width: `${percentage}%` }} />
        </div>
      </td>
      <td className="numeric-cell">
        <AmountValue value={allowance.status === "unlimited" ? "不限" : allowance.formattedRemaining} />
      </td>
      <td className="reset-cell">
        <div className="editable-value reset-value">
          <strong>{formatPeriod(allowance.resetTimeMinutes)}</strong>
          <button type="button" onClick={onEditReset} disabled={!canManage} aria-label="修改重置周期">
            <Pencil size={13} />
          </button>
        </div>
        {allowance.nextResetAt ? (
          <>
            <span>{formatDate(allowance.nextResetAt)} 重置</span>
            <span className="reset-timestamp">时间戳：{formatTimestamp(allowance.nextResetAt)}</span>
          </>
        ) : (
          <span>无下次重置</span>
        )}
      </td>
      {canTransfer ? (
        <td className="transfer-cell">
          <button
            className="secondary-button compact"
            type="button"
            onClick={onTransfer}
            disabled={transferBusy || BigInt(allowance.remaining) === 0n || BigInt(allowance.safeBalance) === 0n}
          >
            <Send size={13} /> 转账
          </button>
        </td>
      ) : null}
    </tr>
  );
}

function DelegateCard({
  delegate,
  index,
  explorer,
  chainId,
  canManage,
  canTransfer,
  busy,
  onEditAllowance,
  onTransfer,
  onRemove,
}: {
  delegate: AllowanceDelegate;
  index: number;
  explorer: string;
  chainId: SupportedChainId;
  canManage: boolean;
  canTransfer: boolean;
  busy: boolean;
  onEditAllowance: (allowance?: TokenAllowance, mode?: "amount" | "reset") => void;
  onTransfer: (allowance: TokenAllowance) => void;
  onRemove: () => void;
}) {
  return (
    <article className="delegate-card">
      <header className="delegate-header">
        <div className="member-identity">
          <span
            className="address-avatar"
            style={{ "--avatar-hue": avatarHue(delegate.address) } as React.CSSProperties}
          >
            {String(index + 1).padStart(2, "0")}
          </span>
          <div>
            <div className="member-title">
              <h3>限额成员 {index + 1}</h3>
              {delegate.isOwner && <span className="owner-tag">同时为拥有者</span>}
            </div>
            <AddressLink address={delegate.address} explorer={explorer} />
          </div>
        </div>
        <div className="delegate-controls">
          <div className="allowance-count">
            <span>{delegate.allowances.length}</span>
            项额度
          </div>
          <button className="secondary-button compact" type="button" onClick={() => onEditAllowance()} disabled={!canManage || busy}>
            <Plus size={14} /> 配置额度
          </button>
          <button className="danger-icon-button" type="button" onClick={onRemove} disabled={!canManage || busy} aria-label="删除限额成员">
            <Trash2 size={16} />
          </button>
        </div>
      </header>

      {delegate.allowances.length > 0 ? (
        <div className="allowance-table-wrap">
          <table className="allowance-table">
            <thead>
              <tr>
                <th scope="col">代币</th>
                <th scope="col">荷包余额</th>
                <th scope="col">当前限额</th>
                <th scope="col">已使用</th>
                <th scope="col">剩余可用</th>
                <th scope="col">重置</th>
                {canTransfer ? <th scope="col">操作</th> : null}
              </tr>
            </thead>
            <tbody>
              {delegate.allowances.map((allowance) => (
                <AllowanceRow
                  key={allowance.tokenAddress}
                  allowance={allowance}
                  explorer={explorer}
                  chainId={chainId}
                  canManage={canManage && !busy}
                  canTransfer={canTransfer}
                  transferBusy={busy}
                  onEditAmount={() => onEditAllowance(allowance, "amount")}
                  onEditReset={() => onEditAllowance(allowance, "reset")}
                  onTransfer={() => onTransfer(allowance)}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="inline-empty">该成员已加入限额合约，但尚未配置代币额度。</div>
      )}
    </article>
  );
}

function Results({
  result,
  canManage,
  busy,
  walletAddress,
  onOpenEditor,
  onRemoveOwner,
  onToggleModule,
  onRemoveDelegate,
  onOwnerTransfer,
  onDelegateTransfer,
}: {
  result: InspectionResult;
  canManage: boolean;
  busy: boolean;
  walletAddress?: Address;
  onOpenEditor: (editor: Exclude<EditorState, null>) => void;
  onRemoveOwner: (owner: Address) => void;
  onToggleModule: () => void;
  onRemoveDelegate: (delegate: Address) => void;
  onOwnerTransfer: () => void;
  onDelegateTransfer: (allowance: TokenAllowance) => void;
}) {
  const totalAllowances = result.allowanceModule.delegates.reduce(
    (sum, delegate) => sum + delegate.allowances.length,
    0,
  );
  const ownerWalletConnected = Boolean(
    walletAddress && result.safe.owners.some(
      (owner) => owner.toLowerCase() === walletAddress.toLowerCase(),
    ),
  );

  return (
    <div className="results" id="results">
      <section className="overview-card">
        <div className="overview-topline">
          <div className="network-badge">
            <span className={`network-dot chain-${result.chain.id}`} />
            {result.chain.name}
            <span className="chain-id">{result.chain.id}</span>
            <span className="environment-badge">{result.chain.environmentLabel}</span>
          </div>
          <div className="freshness">
            <CheckCircle2 size={14} />
            区块 #{Number(result.chain.blockNumber).toLocaleString("en-US")} · {formatDate(result.chain.checkedAt)}
          </div>
        </div>

        <div className="safe-heading">
          <div>
            <h2>荷包概览</h2>
          </div>
          <div className="safe-heading-actions">
            <span className="version-badge">Safe {result.safe.version}</span>
            {ownerWalletConnected ? (
              <button className="primary-button compact" type="button" onClick={onOwnerTransfer} disabled={!canManage || busy}>
                <Send size={14} /> 荷包转账
              </button>
            ) : null}
          </div>
        </div>

        <AddressLink address={result.safe.address} explorer={result.chain.explorerUrl} />

        <div className="metrics-grid">
          <MetricCard
            icon={<Users size={18} />}
            label="拥有者"
            value={result.safe.owners.length}
          />
          <MetricCard
            icon={<KeyRound size={18} />}
            label="签名阈值"
            value={`${result.safe.threshold} / ${result.safe.owners.length}`}
          />
          <MetricCard
            icon={<Gauge size={18} />}
            label="限额成员"
            value={result.allowanceModule.delegates.length}
            detail={`代币额度 ${totalAllowances}`}
          />
          <MetricCard
            icon={<WalletCards size={18} />}
            label={`${result.chain.nativeCurrency.symbol} 余额`}
            value={result.safe.formattedBalance}
            detail={`序号 ${result.safe.nonce}`}
          />
        </div>

        <div className="tracked-balances">
          {result.safe.tokenBalances.map((balance) => (
            <TrackedBalance
              key={balance.tokenAddress}
              balance={balance}
              chainId={result.chain.id}
            />
          ))}
        </div>
      </section>

      <section className="content-section">
        <div className="section-heading">
          <div>
            <h2>荷包拥有者</h2>
          </div>
          <div className="section-actions">
            <span className="count-badge">{result.safe.owners.length}</span>
            <button className="primary-button compact" type="button" onClick={() => onOpenEditor({ kind: "owner" })} disabled={!canManage || busy}>
              <Plus size={15} /> 添加拥有者
            </button>
          </div>
        </div>
        {!canManage ? (
          <div className="management-hint">
            {walletAddress
              ? result.safe.threshold > 1
                ? `该 Safe 的签名阈值为 ${result.safe.threshold}，当前页面仅支持单签写入。`
                : "当前 Privy 钱包不是该荷包的拥有者，仅可查看。"
              : "连接一个荷包拥有者钱包后可进行管理。"}
          </div>
        ) : null}
        <div className="owner-list">
          {result.safe.owners.map((owner, index) => (
            <div className="owner-row" key={owner}>
              <div className="owner-index">{String(index + 1).padStart(2, "0")}</div>
              <span
                className="owner-dot"
                style={{ "--avatar-hue": avatarHue(owner) } as React.CSSProperties}
              />
              <AddressLink address={owner} explorer={result.chain.explorerUrl} />
              <button
                className="danger-icon-button"
                type="button"
                onClick={() => onRemoveOwner(owner)}
                disabled={!canManage || busy || result.safe.owners.length === 1}
                aria-label="删除拥有者"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      </section>

      <section className="content-section">
        <div className="section-heading module-heading">
          <div>
            <h2>限额合约成员</h2>
          </div>
          <div className="module-state-group">
            <span className={`module-state ${result.allowanceModule.deployed ? "deployed" : "missing"}`}>
              {result.allowanceModule.deployed ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
              {result.allowanceModule.deployed ? "合约已部署" : "合约未部署"}
            </span>
            {result.allowanceModule.deployed && (
              <span className={`module-state ${result.allowanceModule.enabled ? "enabled" : "disabled"}`}>
                {result.allowanceModule.enabled ? "限额模块已启用" : "限额模块未启用"}
              </span>
            )}
            {result.allowanceModule.deployed ? (
              <button className="secondary-button compact" type="button" onClick={onToggleModule} disabled={!canManage || busy}>
                {result.allowanceModule.enabled ? "关闭模块" : "开启模块"}
              </button>
            ) : null}
            {result.allowanceModule.deployed && result.allowanceModule.enabled ? (
              <button className="primary-button compact" type="button" onClick={() => onOpenEditor({ kind: "delegate" })} disabled={!canManage || busy}>
                <Plus size={15} /> 添加成员
              </button>
            ) : null}
          </div>
        </div>

        <div className="module-address-row">
          <span>当前模块</span>
          <AddressLink address={result.allowanceModule.address} explorer={result.chain.explorerUrl} />
        </div>

        {!result.allowanceModule.deployed ? (
          <div className="notice notice-warning">
            <TriangleAlert size={18} />
            <div>
              <strong>所选网络上没有这个限额合约</strong>
            </div>
          </div>
        ) : !result.allowanceModule.enabled ? (
          <div className="notice notice-neutral">
            <ShieldCheck size={18} />
            <div>
              <strong>该荷包尚未启用当前限额模块</strong>
            </div>
          </div>
        ) : null}

        {result.allowanceModule.delegates.length > 0 ? (
          <div className="delegate-list">
            {result.allowanceModule.delegates.map((delegate, index) => (
              <DelegateCard
                key={delegate.address}
                delegate={delegate}
                index={index}
                explorer={result.chain.explorerUrl}
                chainId={result.chain.id}
                canManage={canManage && result.allowanceModule.enabled}
                canTransfer={Boolean(
                  result.allowanceModule.enabled &&
                  walletAddress &&
                  delegate.address.toLowerCase() === walletAddress.toLowerCase()
                )}
                busy={busy}
                onEditAllowance={(allowance, mode) => onOpenEditor({
                  kind: "allowance",
                  delegate: delegate.address,
                  mode: allowance ? (mode ?? "amount") : "create",
                  allowance,
                })}
                onTransfer={onDelegateTransfer}
                onRemove={() => onRemoveDelegate(delegate.address)}
              />
            ))}
          </div>
        ) : result.allowanceModule.deployed ? (
          <div className="section-empty">
            <div className="empty-icon"><Users size={22} /></div>
            <h3>没有限额成员</h3>
          </div>
        ) : null}
      </section>
    </div>
  );
}

export function Inspector({
  initialAddress,
  initialChainId = DEFAULT_CHAIN_ID,
  initialEnvironment,
}: InspectorProps) {
  const wallet = useWalletConnection();
  const [address, setAddress] = useState(initialAddress);
  const [chainFamily, setChainFamily] = useState<ChainFamily>(
    getChainFamily(initialChainId),
  );
  const [environment, setEnvironment] = useState<SafeEnvironment>(
    initialEnvironment ?? DEFAULT_SAFE_ENVIRONMENT,
  );
  const [result, setResult] = useState<InspectionResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState<RecentSearch[]>([]);
  const [editor, setEditor] = useState<EditorState>(null);
  const [transferEditor, setTransferEditor] = useState<TransferState>(null);
  const [writeBusy, setWriteBusy] = useState(false);
  const [writeError, setWriteError] = useState("");
  const [lastTransaction, setLastTransaction] = useState<Hash>();

  useEffect(() => {
    let timer: number | undefined;
    try {
      const stored = window.localStorage.getItem(RECENT_SEARCHES_KEY);
      if (stored) {
        const searches = JSON.parse(stored) as Array<Partial<RecentSearch>>;
        const validSearches = searches.flatMap((search) => {
          const chainId = Number(search.chainId);
          const nextEnvironment = isSafeEnvironment(search.environment)
            ? search.environment
            : DEFAULT_SAFE_ENVIRONMENT;
          if (
            !search.address ||
            !isSupportedChainId(chainId) ||
            !isChainEnvironmentMatch(chainId, nextEnvironment)
          ) {
            return [];
          }
          return [{ address: search.address, chainId, environment: nextEnvironment }];
        });
        timer = window.setTimeout(() => setRecent(validSearches), 0);
      }
    } catch {
      // Local storage is optional; inspection works without it.
    }
    return () => window.clearTimeout(timer);
  }, []);

  const saveRecent = useCallback((entry: RecentSearch) => {
    setRecent((current) => {
      const next = [
        entry,
        ...current.filter(
          (item) =>
            item.address.toLowerCase() !== entry.address.toLowerCase() ||
            item.chainId !== entry.chainId ||
            item.environment !== entry.environment,
        ),
      ].slice(0, 4);
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const runInspection = useCallback(
    async (
      nextAddress = address,
      nextEnvironment: SafeEnvironment = environment,
      nextChainFamily: ChainFamily = chainFamily,
    ) => {
      const normalizedAddress = nextAddress.trim();
      if (!normalizedAddress) {
        setError("请输入荷包地址后再查询。");
        return;
      }

      setAddress(normalizedAddress);
      setLoading(true);
      setError("");
      setResult(null);

      const nextChainId = getChainIdForSelection(nextChainFamily, nextEnvironment);
      const nextConfig = getChainConfig(nextChainId, nextEnvironment);
      if (!nextConfig.allowanceModuleAddress) {
        setLoading(false);
        setError("Pharos 正式链荷包合约尚未部署。");
        return;
      }

      const query = new URLSearchParams({
        address: normalizedAddress,
        chainId: String(nextChainId),
        environment: nextEnvironment,
      });

      try {
        const response = await fetch(`/api/inspect?${query.toString()}`, {
          cache: "no-store",
        });
        const payload = (await response.json()) as InspectionResult | { error: string };
        if (!response.ok || "error" in payload) {
          throw new Error("error" in payload ? payload.error : "查询失败");
        }

        setResult(payload);
        setChainFamily(payload.chain.family);
        setEnvironment(payload.chain.environment);
        saveRecent({
          address: payload.safe.address,
          chainId: payload.chain.id,
          environment: payload.chain.environment,
        });
        window.history.replaceState(
          null,
          "",
          `/?address=${payload.safe.address}&chainId=${payload.chain.id}&environment=${payload.chain.environment}`,
        );
        window.setTimeout(() => {
          document.getElementById("results")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 80);
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : "查询失败，请稍后重试。");
      } finally {
        setLoading(false);
      }
    },
    [address, chainFamily, environment, saveRecent],
  );

  useEffect(() => {
    if (initialAddress) {
      queueMicrotask(() => void runInspection(
        initialAddress,
        initialEnvironment ?? DEFAULT_SAFE_ENVIRONMENT,
        getChainFamily(initialChainId),
      ));
    }
    // Only inspect the URL-provided address on the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canManage = Boolean(
    result &&
    wallet.address &&
    result.safe.threshold === 1 &&
    result.safe.owners.some((owner) => owner.toLowerCase() === wallet.address?.toLowerCase()),
  );

  const executeContractAction = useCallback(async (action: ContractAction) => {
    if (!result) return;
    const toastId = toast.loading("正在等待钱包确认…", { duration: Infinity });
    setWriteBusy(true);
    setWriteError("");
    setLastTransaction(undefined);
    try {
      const connection = await wallet.getConnection(result.chain.id);
      const contract = new SafeContract({
        chainId: result.chain.id,
        environment: result.chain.environment,
        safeAddress: result.safe.address,
        signerAddress: connection.address,
        provider: connection.provider,
      });
      const transactionHash = await action(contract);
      setLastTransaction(transactionHash);
      setEditor(null);
      setTransferEditor(null);
      toast.success("操作成功，交易已在链上确认。", {
        id: toastId,
        duration: 5_000,
        description: transactionHash ? (
          <a
            className="toast-transaction-link mono"
            href={`${result.chain.explorerUrl}/tx/${transactionHash}`}
            target="_blank"
            rel="noreferrer"
          >
            {shortAddress(transactionHash, 10, 8)}
            <ArrowUpRight size={13} />
          </a>
        ) : undefined,
      });
      await runInspection(
        result.safe.address,
        result.chain.environment,
        result.chain.family,
      );
    } catch (actionError) {
      const friendlyError = friendlyContractError(actionError);
      setWriteError(friendlyError);
      toast.error(friendlyError, { id: toastId, duration: 5_000 });
    } finally {
      setWriteBusy(false);
    }
  }, [result, runInspection, wallet]);

  function removeOwner(owner: Address) {
    if (!window.confirm(`确定删除拥有者 ${owner} 吗？`)) return;
    void executeContractAction((contract) => contract.removeOwner(owner));
  }

  function toggleModule() {
    if (!result) return;
    const enabled = result.allowanceModule.enabled;
    if (enabled && !window.confirm("关闭限额模块后，成员将暂时无法使用额度。确定继续吗？")) return;
    void executeContractAction((contract) => enabled
      ? contract.disableAllowanceModule()
      : contract.enableAllowanceModule());
  }

  function removeDelegate(delegate: Address) {
    if (!window.confirm(`确定删除限额成员 ${delegate} 及其全部额度吗？`)) return;
    void executeContractAction((contract) => contract.removeDelegate(delegate));
  }

  function submitEditorAddress(nextAddress: Address) {
    if (!editor) return;
    if (editor.kind === "owner") {
      void executeContractAction((contract) => contract.addOwner(nextAddress));
    } else if (editor.kind === "delegate") {
      void executeContractAction((contract) => contract.addDelegate(nextAddress));
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runInspection();
  }

  function selectRecent(item: RecentSearch) {
    const nextFamily = getChainFamily(item.chainId);
    setChainFamily(nextFamily);
    setEnvironment(item.environment);
    void runInspection(item.address, item.environment, nextFamily);
  }

  function selectChain(nextFamily: ChainFamily) {
    if (nextFamily === chainFamily) return;
    const nextEnvironment = DEFAULT_SAFE_ENVIRONMENT;
    setChainFamily(nextFamily);
    setEnvironment(nextEnvironment);
    setResult(null);
    setError("");
    setEditor(null);
    setTransferEditor(null);
    if (address.trim()) void runInspection(address, nextEnvironment, nextFamily);
  }

  function selectEnvironment(nextEnvironment: SafeEnvironment) {
    if (nextEnvironment === environment) return;
    const nextChainId = getChainIdForSelection(chainFamily, nextEnvironment);
    const nextConfig = getChainConfig(nextChainId, nextEnvironment);
    setEnvironment(nextEnvironment);
    setResult(null);
    setError("");
    setEditor(null);
    setTransferEditor(null);
    if (address.trim() && nextConfig.allowanceModuleAddress) {
      void runInspection(address, nextEnvironment, chainFamily);
    }
  }

  const selectedChainId = getChainIdForSelection(chainFamily, environment);
  const selectedChainConfig = getChainConfig(selectedChainId, environment);
  const contractConfigured = Boolean(selectedChainConfig.allowanceModuleAddress);

  return (
    <main>
      <nav className="topbar">
        <div className="nav-inner">
          <Link className="brand" href="/" aria-label="Pouch Inspector 首页">
            <span className="brand-symbol"><span /></span>
            <span>Pouch Inspector</span>
          </Link>
          <WalletButton />
        </div>
      </nav>

      <div className="page-shell">
        <section className="query-card">
          <div className="query-header">
            <div>
              <span className="step-number">01</span>
              <h2>网络</h2>
            </div>
          </div>

          <div className="chain-options" role="radiogroup" aria-label="选择区块链">
            {CHAIN_FAMILY_OPTIONS.map((option) => {
              const selected = option.value === chainFamily;
              return (
                <button
                  type="button"
                  key={option.value}
                  className={`chain-option ${option.value}${selected ? " selected" : ""}`}
                  role="radio"
                  aria-checked={selected}
                  onClick={() => selectChain(option.value)}
                  disabled={loading}
                >
                  <span className="chain-icon">{option.icon}</span>
                  <span className="chain-option-copy">
                    <strong>{option.label}</strong>
                    <small>{option.description}</small>
                  </span>
                  {selected ? <Check size={17} /> : null}
                </button>
              );
            })}
          </div>

          <div className="environment-selector" aria-label="选择荷包合约环境">
            <div className="environment-selector-copy">
              <span className="step-number">合约</span>
              <div>
                <strong>荷包合约</strong>
                <small>
                  {chainFamily === "bttc"
                    ? "BTTC 主网上的 Safe 限额合约"
                    : "测试合约使用 Atlantic；正式合约使用 Pharos 主网"}
                </small>
              </div>
            </div>
            <div className="environment-options" role="radiogroup" aria-label="荷包合约环境">
              {SAFE_ENVIRONMENT_OPTIONS.map((option) => {
                const selected = option.value === environment;
                const optionChainId = getChainIdForSelection(chainFamily, option.value);
                const optionConfig = getChainConfig(optionChainId, option.value);
                const moduleAddress = optionConfig.allowanceModuleAddress;
                return (
                  <button
                    type="button"
                    key={option.value}
                    className={`environment-option${selected ? " selected" : ""}${moduleAddress ? "" : " unavailable"}`}
                    role="radio"
                    aria-checked={selected}
                    onClick={() => selectEnvironment(option.value)}
                    disabled={loading}
                  >
                    <span className="environment-option-title">{option.label}</span>
                    <span className="environment-option-address mono">
                      {moduleAddress ? shortAddress(moduleAddress, 6, 4) : "待部署"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {!contractConfigured ? (
            <div className="contract-pending" role="status">
              <TriangleAlert size={15} />
              Pharos 正式链荷包合约尚未部署，地址位置已预留。
            </div>
          ) : null}

          <form onSubmit={submit} className="search-form">
            <label htmlFor="safe-address">
              <span className="step-number">02</span>
              荷包地址
              <small>{selectedChainConfig.chain.name} · {selectedChainId}</small>
            </label>
            <div className="search-control">
              <Search size={19} />
              <input
                id="safe-address"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="0x…"
                spellCheck={false}
                autoComplete="off"
                aria-describedby={error ? "query-error" : undefined}
              />
              {address && (
                <button className="clear-button" type="button" onClick={() => setAddress("")} aria-label="清空地址">
                  <XCircle size={17} />
                </button>
              )}
              <button className="inspect-button" type="submit" disabled={loading || !contractConfigured}>
                {loading ? <LoaderCircle className="spin" size={17} /> : <ArrowRight size={17} />}
                {loading ? "读取中" : "开始查询"}
              </button>
            </div>
          </form>

          {error && (
            <div className="query-error" id="query-error" role="alert">
              <TriangleAlert size={16} />
              <span>{error}</span>
              <button type="button" onClick={() => void runInspection()}>重试</button>
            </div>
          )}

          {recent.length > 0 && (
            <div className="recent-searches">
              <span>最近查询</span>
              <div>
                {recent.map((item) => (
                  <button
                    type="button"
                    key={`${item.chainId}-${item.environment}-${item.address}`}
                    onClick={() => selectRecent(item)}
                  >
                    <i className={`network-dot chain-${item.chainId}`} />
                    <span className="mono">{shortAddress(item.address, 6, 4)}</span>
                    <small>
                      {getChainFamily(item.chainId) === "bttc" ? "BTTC" : "Pharos"}
                      {" · "}
                      {item.environment === "production" ? "正式" : "测试"}
                    </small>
                  </button>
                ))}
              </div>
            </div>
          )}

        </section>

        {loading && <LoadingState />}
        {!loading && result ? (
          <>
            {writeError ? (
              <div className="write-notice error" role="alert">
                <TriangleAlert size={16} />
                <span>{writeError}</span>
              </div>
            ) : null}
            {lastTransaction ? (
              <a className="write-notice success" href={`${result.chain.explorerUrl}/tx/${lastTransaction}`} target="_blank" rel="noreferrer">
                <CheckCircle2 size={16} />交易已确认：{shortAddress(lastTransaction, 10, 8)}<ArrowUpRight size={14} />
              </a>
            ) : null}
            <Results
              result={result}
              canManage={canManage}
              busy={writeBusy}
              walletAddress={wallet.address}
              onOpenEditor={setEditor}
              onRemoveOwner={removeOwner}
              onToggleModule={toggleModule}
              onRemoveDelegate={removeDelegate}
              onOwnerTransfer={() => setTransferEditor({
                kind: "owner",
                balances: result.safe.tokenBalances,
              })}
              onDelegateTransfer={(allowance) => setTransferEditor({ kind: "delegate", allowance })}
            />
          </>
        ) : null}

        {!loading && !result && !error && (
          <section className="empty-preview">
            <div className="preview-grid" aria-hidden="true">
              <span /><span /><span /><span />
            </div>
            <div className="empty-preview-content">
              <div className="empty-icon"><Search size={22} /></div>
              <h2>等待一个荷包地址</h2>
            </div>
          </section>
        )}
      </div>

      <footer>
        <span>Pouch Inspector</span>
      </footer>

      {editor && result ? (
        <ManagementDialog
          key={`${editor.kind}-${editor.kind === "allowance" ? `${editor.delegate}-${editor.mode}-${editor.allowance?.tokenAddress ?? "new"}` : "new"}`}
          editor={editor}
          chainId={result.chain.id}
          busy={writeBusy}
          onClose={() => setEditor(null)}
          onSubmitAddress={submitEditorAddress}
          onSubmitAllowance={(options) => void executeContractAction((contract) => {
            if (options.mode === "amount") return contract.updateAllowanceAmount(options);
            if (options.mode === "reset") return contract.updateAllowanceReset(options);
            return contract.setAllowance(options);
          })}
        />
      ) : null}
      {transferEditor && result ? (
        <TransferDialog
          key={`${transferEditor.kind}-${transferEditor.kind === "delegate" ? transferEditor.allowance.tokenAddress : result.safe.address}`}
          transfer={transferEditor}
          chainId={result.chain.id}
          busy={writeBusy}
          onClose={() => setTransferEditor(null)}
          onSubmit={(submission) => void executeContractAction((contract) => {
            const { kind, ...options } = submission;
            return kind === "owner"
              ? contract.transferTokenAsOwner(options)
              : contract.transferTokenAsDelegate(options);
          })}
        />
      ) : null}
    </main>
  );
}
