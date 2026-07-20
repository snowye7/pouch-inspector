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
  Search,
  ShieldCheck,
  TriangleAlert,
  Users,
  WalletCards,
  XCircle,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import type { SupportedChainId } from "@/lib/chains";
import { getTrackedToken } from "@/lib/tokens";
import type {
  AllowanceDelegate,
  InspectionResult,
  SafeTokenBalance,
  TokenAllowance,
} from "@/lib/types";

interface InspectorProps {
  initialAddress: string;
  initialChain: SupportedChainId;
}

interface RecentSearch {
  address: string;
  chainId: SupportedChainId;
}

const RECENT_SEARCHES_KEY = "pouch-inspector-recent";
const TEST_SAFE_ADDRESS = "0x1c1a4c98e4cccd59234fbbe1348e3f93947e240b";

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

function formatPeriod(minutes: number) {
  if (minutes === 0) return "不自动重置";
  if (minutes % 43_200 === 0) return `${minutes / 43_200} 个月`;
  if (minutes % 10_080 === 0) return `${minutes / 10_080} 周`;
  if (minutes % 1_440 === 0) return `${minutes / 1_440} 天`;
  if (minutes % 60 === 0) return `${minutes / 60} 小时`;
  return `${minutes} 分钟`;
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
}: {
  allowance: TokenAllowance;
  explorer: string;
  chainId: SupportedChainId;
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
      <td className="numeric-cell"><strong>{allowance.formattedSafeBalance}</strong></td>
      <td className="numeric-cell">
        <strong>{allowance.status === "unlimited" ? "不限" : allowance.formattedAmount}</strong>
      </td>
      <td className="numeric-cell usage-cell">
        <strong>{allowance.formattedSpent}</strong>
        <div className="usage-track" aria-label={`已使用 ${percentage.toFixed(2)}%`}>
          <span style={{ width: `${percentage}%` }} />
        </div>
      </td>
      <td className="numeric-cell">
        <strong>{allowance.status === "unlimited" ? "不限" : allowance.formattedRemaining}</strong>
      </td>
      <td className="reset-cell">
        <strong>{formatPeriod(allowance.resetTimeMinutes)}</strong>
        <span>{allowance.nextResetAt ? `${formatDate(allowance.nextResetAt)} 重置` : "无下次重置"}</span>
      </td>
    </tr>
  );
}

function DelegateCard({
  delegate,
  index,
  explorer,
  chainId,
}: {
  delegate: AllowanceDelegate;
  index: number;
  explorer: string;
  chainId: SupportedChainId;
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
        <div className="allowance-count">
          <span>{delegate.allowances.length}</span>
          项额度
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
              </tr>
            </thead>
            <tbody>
              {delegate.allowances.map((allowance) => (
                <AllowanceRow
                  key={allowance.tokenAddress}
                  allowance={allowance}
                  explorer={explorer}
                  chainId={chainId}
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

function Results({ result }: { result: InspectionResult }) {
  const totalAllowances = result.allowanceModule.delegates.reduce(
    (sum, delegate) => sum + delegate.allowances.length,
    0,
  );

  return (
    <div className="results" id="results">
      <section className="overview-card">
        <div className="overview-topline">
          <div className="network-badge">
            <span className={`network-dot chain-${result.chain.id}`} />
            {result.chain.id === 1029 ? "BTTC 测试链" : "BTTC 主链"}
            <span className="chain-id">{result.chain.id}</span>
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
          <span className="version-badge">Safe {result.safe.version}</span>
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
            label="BTT 余额"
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
          <span className="count-badge">{result.safe.owners.length}</span>
        </div>
        <div className="owner-list">
          {result.safe.owners.map((owner, index) => (
            <div className="owner-row" key={owner}>
              <div className="owner-index">{String(index + 1).padStart(2, "0")}</div>
              <span
                className="owner-dot"
                style={{ "--avatar-hue": avatarHue(owner) } as React.CSSProperties}
              />
              <AddressLink address={owner} explorer={result.chain.explorerUrl} />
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

export function Inspector({ initialAddress, initialChain }: InspectorProps) {
  const [address, setAddress] = useState(initialAddress);
  const [chainId, setChainId] = useState<SupportedChainId>(initialChain);
  const [result, setResult] = useState<InspectionResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState<RecentSearch[]>([]);

  useEffect(() => {
    let timer: number | undefined;
    try {
      const stored = window.localStorage.getItem(RECENT_SEARCHES_KEY);
      if (stored) {
        const searches = JSON.parse(stored) as RecentSearch[];
        timer = window.setTimeout(() => setRecent(searches), 0);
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
            item.chainId !== entry.chainId,
        ),
      ].slice(0, 4);
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const runInspection = useCallback(
    async (nextAddress = address, nextChain = chainId) => {
      const normalizedAddress = nextAddress.trim();
      if (!normalizedAddress) {
        setError("请输入荷包地址后再查询。");
        return;
      }

      setAddress(normalizedAddress);
      setChainId(nextChain);
      setLoading(true);
      setError("");
      setResult(null);

      const query = new URLSearchParams({
        address: normalizedAddress,
        chainId: String(nextChain),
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
        saveRecent({ address: payload.safe.address, chainId: nextChain });
        window.history.replaceState(
          null,
          "",
          `/?address=${payload.safe.address}&chain=${nextChain}`,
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
    [address, chainId, saveRecent],
  );

  useEffect(() => {
    if (initialAddress) {
      queueMicrotask(() => void runInspection(initialAddress, initialChain));
    }
    // Only inspect the URL-provided address on the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const inputHint = useMemo(
    () => (chainId === 1029 ? "1029 测试链" : "199 主链"),
    [chainId],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runInspection();
  }

  function selectRecent(item: RecentSearch) {
    void runInspection(item.address, item.chainId);
  }

  return (
    <main>
      <nav className="topbar">
        <div className="nav-inner">
          <Link className="brand" href="/" aria-label="Pouch Inspector 首页">
            <span className="brand-symbol"><span /></span>
            <span>Pouch Inspector</span>
          </Link>
        </div>
      </nav>

      <div className="page-shell">
        <section className="query-card">
          <div className="query-header">
            <div>
              <span className="step-number">01</span>
              <h2>选择网络</h2>
            </div>
          </div>

          <div className="chain-picker" role="radiogroup" aria-label="选择网络">
            <button
              type="button"
              role="radio"
              aria-checked={chainId === 1029}
              className={chainId === 1029 ? "active" : ""}
              onClick={() => setChainId(1029)}
            >
              <span className="chain-icon testnet">测</span>
              <span><strong>测试链</strong><small>BTTC · 1029</small></span>
              <span className="radio-mark">{chainId === 1029 && <Check size={13} />}</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={chainId === 199}
              className={chainId === 199 ? "active" : ""}
              onClick={() => setChainId(199)}
            >
              <span className="chain-icon mainnet">主</span>
              <span><strong>主链</strong><small>BTTC · 199</small></span>
              <span className="radio-mark">{chainId === 199 && <Check size={13} />}</span>
            </button>
          </div>

          <form onSubmit={submit} className="search-form">
            <label htmlFor="safe-address">
              <span className="step-number">02</span>
              荷包地址
              <small>{inputHint}</small>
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
              <button className="inspect-button" type="submit" disabled={loading}>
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
                    key={`${item.chainId}-${item.address}`}
                    onClick={() => selectRecent(item)}
                  >
                    <i className={`network-dot chain-${item.chainId}`} />
                    <span className="mono">{shortAddress(item.address, 6, 4)}</span>
                    <small>{item.chainId}</small>
                  </button>
                ))}
              </div>
            </div>
          )}

          {recent.length === 0 && (
            <div className="sample-search">
              <button
                type="button"
                onClick={() => selectRecent({ address: TEST_SAFE_ADDRESS, chainId: 1029 })}
              >
                使用 1029 链上样本 <ArrowRight size={13} />
              </button>
            </div>
          )}
        </section>

        {loading && <LoadingState />}
        {!loading && result && <Results result={result} />}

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
    </main>
  );
}
