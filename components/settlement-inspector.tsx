"use client";

import { useEffect, useRef, useState } from "react";
import { createPublicClient, type Hash } from "viem";
import { useWalletConnection } from "@/components/providers";
import {
  bttcMainnet,
  getRpcTransport,
  isSupportedChainId,
  pharosMainnet,
  pharosTestnet,
  type SupportedChainId,
} from "@/lib/chains";
import {
  buildSettlementCall,
  decodeSettlementResult,
  DEFAULT_SETTLEMENT_ADDRESS,
  encodeSettlementTransferId,
  fillSendDebugFields,
  getSettlementChainOption,
  getSettlementClients,
  getSettlementFields,
  getSettlementOperation,
  SEND_DEBUG_VALIDITY_MINUTES,
  settlementChainOptions,
  settlementErrorMessage,
  settlementOperations,
} from "@/lib/settlement";
import styles from "./settlement-inspector.module.css";

const networks = [bttcMainnet, pharosTestnet, pharosMainnet];
const operationGroups = ["合约查询", "用户与金库", "合约管理与升级", "ERC-20 授权与余额"];
const storageKey = "pouch-inspector.settlement.draft.v1";
const descriptions: Record<string, string> = {
  send: "填写报价的完整参数，并先授权支付代币。targetToken 和 receiver 接受 TRON 地址。",
  release: "金库执行。deposit 填源链事实和本链放款条款。",
  refund: "金库执行。填写原提币单号和实际退款金额。",
  confirmDelivery: "金库执行。deliveryTxId 填最终到账交易哈希。",
  initialize: "用于尚未初始化的代理。",
  proxiableUUID: "此方法请用实现合约地址查询。",
  renounceOwnership: "当前实现拒绝放弃所有权。",
  upgradeToAndCall: "由 Owner 在代理上执行。无需初始化调用时，data 填 0x。",
  "erc20.approve": "授权对象为当前结算合约。amount 填代币最小单位整数。",
  "erc20.allowance": "查询当前钱包授权给结算合约的额度。",
  "erc20.balanceOf": "查询当前钱包代币余额，结果采用最小单位。",
};

type Field = ReturnType<typeof getSettlementFields>[number];
type Action = "switch" | "read" | "simulate" | "send";

interface Draft {
  chainId: SupportedChainId;
  settlementAddress: string;
  tokenAddress: string;
  operation: string;
  valuesByOperation: Record<string, Record<string, string>>;
}

interface Result {
  status: "pending" | "success" | "error";
  message: string;
  details?: Record<string, unknown>;
  transaction?: { hash: Hash; explorer: string };
}

const emptyDraft: Draft = {
  chainId: bttcMainnet.id,
  settlementAddress: DEFAULT_SETTLEMENT_ADDRESS,
  tokenAddress: "",
  operation: "owner",
  valuesByOperation: {},
};

function restoreDraft(): Draft {
  const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as Partial<Draft> | null;
  if (!saved) return emptyDraft;
  return {
    chainId: typeof saved.chainId === "number" && isSupportedChainId(saved.chainId) ? saved.chainId : emptyDraft.chainId,
    settlementAddress: typeof saved.settlementAddress === "string" ? saved.settlementAddress : emptyDraft.settlementAddress,
    tokenAddress: typeof saved.tokenAddress === "string" ? saved.tokenAddress : emptyDraft.tokenAddress,
    operation: saved.operation && getSettlementOperation(saved.operation) ? saved.operation : emptyDraft.operation,
    valuesByOperation: saved.valuesByOperation ?? {},
  };
}

function fieldPlaceholder(field: Field) {
  if (field.allowTron) return "0x…、T… 或 41…";
  if (field.type === "address[]") return "每行或逗号分隔一个地址";
  if (field.name === "validUntil") return "Unix 秒";
  if (field.type.startsWith("uint")) return "十进制整数";
  if (field.type.startsWith("bytes") || field.type === "address") return "0x…";
  return undefined;
}

function formatLocalExpiry(value: string) {
  if (!/^\d+$/.test(value)) return "";
  const expiry = new Date(Number(value) * 1000);
  return Number.isNaN(expiry.getTime()) ? "" : expiry.toLocaleString("zh-CN", { hour12: false });
}

function ParameterField({ field, value, change }: {
  field: Field;
  value: string;
  change: (value: string) => void;
}) {
  if (field.chainLabel) {
    const chain = getSettlementChainOption(value);
    return (
      <label>
        {field.chainLabel}
        <select value={chain?.id ?? ""} onChange={(event) => change(event.currentTarget.value)}>
          <option value="" disabled>请选择{field.chainLabel}</option>
          {settlementChainOptions.map(({ id, name }) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
      </label>
    );
  }
  if (field.transferIdEncoding) {
    let preview = "";
    let validation = "";
    if (value.trim()) {
      try {
        preview = encodeSettlementTransferId(value, field.transferIdEncoding);
      } catch (error) {
        validation = error instanceof Error ? error.message : "transferId 无效。";
      }
    }
    return (
      <label className={styles.wide}>
        <span>transferId <small>订单号原文或 bytes32</small></span>
        <input value={value} spellCheck={false} autoComplete="off"
          placeholder="例如 ORDER-1001" onChange={(event) => change(event.currentTarget.value)} />
        {preview && <code className={styles.idPreview}>链上 ID {preview}</code>}
        {validation && <small className={styles.idError}>{validation}</small>}
      </label>
    );
  }
  const common = {
    value,
    spellCheck: false,
    autoComplete: "off",
    placeholder: fieldPlaceholder(field),
  };
  const multiline = field.type === "address[]" || field.type === "bytes";
  const localExpiry = field.name === "validUntil" ? formatLocalExpiry(value) : "";
  return (
    <label className={multiline ? styles.wide : undefined}>
      <span>{field.name} <small>{field.type}</small></span>
      {field.type === "bool" ? (
        <select value={value} onChange={(event) => change(event.currentTarget.value)}>
          <option value="">请选择</option>
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      ) : multiline ? (
        <textarea {...common} onChange={(event) => change(event.currentTarget.value)} rows={2} />
      ) : (
        <input
          {...common}
          inputMode={field.type.startsWith("uint") ? "numeric" : undefined}
          onChange={(event) => change(event.currentTarget.value)}
        />
      )}
      {localExpiry && <small>本地到期时间 {localExpiry}</small>}
    </label>
  );
}

export function SettlementInspector() {
  const wallet = useWalletConnection();
  const [draft, setDraft] = useState(emptyDraft);
  const [draftReady, setDraftReady] = useState(false);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [activity, setActivity] = useState<Action | null>(null);
  const [quickFillStatus, setQuickFillStatus] = useState("");
  const inFlight = useRef(false);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        setDraft(restoreDraft());
      } catch {
        setStorageAvailable(false);
      } finally {
        setDraftReady(true);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!draftReady) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(draft));
    } catch {
      // Storage can be disabled by the browser. Keep the in-memory form usable.
      const frame = requestAnimationFrame(() => setStorageAvailable(false));
      return () => cancelAnimationFrame(frame);
    }
  }, [draft, draftReady]);

  const operation = getSettlementOperation(draft.operation) ?? getSettlementOperation("owner")!;
  const fieldValues = draft.valuesByOperation[operation.id] ?? {};
  const fields = getSettlementFields(operation);
  const tupleGroups = [...new Set(fields.flatMap((field) => field.group ? [field.group] : []))];
  const chain = networks.find((option) => option.id === draft.chainId) ?? bttcMainnet;
  const canUseWallet = wallet.ready && wallet.authenticated && Boolean(wallet.address);

  function updateDraft(change: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...change }));
  }

  function updateField(key: string, value: string) {
    setDraft((current) => ({
      ...current,
      valuesByOperation: {
        ...current.valuesByOperation,
        [operation.id]: { ...current.valuesByOperation[operation.id], [key]: value },
      },
    }));
  }

  function quickFill() {
    try {
      const generated = fillSendDebugFields(operation, fieldValues);
      const count = Object.keys(generated).length;
      if (count) {
        setDraft((current) => ({
          ...current,
          valuesByOperation: {
            ...current.valuesByOperation,
            [operation.id]: { ...current.valuesByOperation[operation.id], ...generated },
          },
        }));
      }
      setQuickFillStatus(count ? `已填入 ${count} 个空白参数。` : "调试参数已填写。清空对应字段后可重新生成。");
    } catch (error) {
      setQuickFillStatus(settlementErrorMessage(error, operation));
    }
  }

  function renderField(field: Field) {
    const value = fieldValues[field.key] ?? (field.name === "data" ? "0x" : field.key === "value" ? "0" : "");
    return <ParameterField key={field.key} field={field} value={value} change={(next) => updateField(field.key, next)} />;
  }

  async function execute(action: Action) {
    if (!wallet.address || !canUseWallet || inFlight.current) return;
    inFlight.current = true;
    try {
      setActivity(action);
      setResult({ status: "pending", message: action === "send" ? "请在钱包中确认交易。" : "正在连接目标网络…" });
      const account = wallet.address;
      const call = action === "switch" ? undefined : buildSettlementCall(operation, {
        settlementAddress: draft.settlementAddress,
        tokenAddress: draft.tokenAddress,
        values: fieldValues,
      }, account);
      const connection = await wallet.getConnection(chain.id);
      if (connection.address.toLowerCase() !== account.toLowerCase()) {
        throw new Error("钱包账户已变化，请重新执行。");
      }
      const { reader, writer } = await getSettlementClients(chain, connection);
      if (!call) {
        setResult({ status: "success", message: `钱包已连接到 ${chain.name}（${chain.id}）。` });
        return;
      }
      if (!(await reader.getCode({ address: call.to }))) {
        throw new Error("该地址在所选网络上没有合约代码。");
      }
      const details = { 网络: chain.id, 合约: call.to, 方法: operation.method.name };
      if (action !== "send") {
        const { data } = await reader.call({ ...call, account });
        setResult({
          status: "success",
          message: action === "simulate" ? "模拟执行成功。" : "查询成功。",
          details: { ...details, ...decodeSettlementResult(operation, data ?? "0x") },
        });
        return;
      }
      const hash = await writer.sendTransaction(call);
      const transaction = { hash, explorer: chain.blockExplorers.default.url };
      setResult({ status: "pending", message: "交易已广播，等待回执。", details, transaction });
      // Receipt lookups stay on the network on which the transaction was submitted.
      const receiptClient = createPublicClient({ chain, transport: getRpcTransport(chain.id) });
      try {
        let replacementReason: string | undefined;
        const receipt = await receiptClient.waitForTransactionReceipt({
          hash,
          timeout: 45_000,
          onReplaced: ({ reason }) => { replacementReason = reason; },
        });
        const replaced = replacementReason !== undefined && replacementReason !== "repriced";
        const success = !replaced && receipt.status === "success";
        setResult({
          status: success ? "success" : "error",
          message: replaced ? "原交易已被取消或替换。" : success ? "交易已确认。" : "交易已上链，合约执行回退。",
          transaction: { ...transaction, hash: receipt.transactionHash },
          details: { ...details, 区块: receipt.blockNumber, Gas: receipt.gasUsed },
        });
      } catch {
        setResult({ status: "pending", message: "交易已广播，暂未取得回执。请用交易哈希查看状态。", transaction, details });
      }
    } catch (error) {
      setResult({ status: "error", message: settlementErrorMessage(error, operation) });
    } finally {
      inFlight.current = false;
      setActivity(null);
    }
  }

  return (
    <section className={styles.page} aria-labelledby="settlement-title">
      <header className={styles.heading}>
        <h1 id="settlement-title">结算合约调试</h1>
      </header>
      <form className={styles.form} onSubmit={(event) => event.preventDefault()}>
        <fieldset disabled={!draftReady || activity !== null} className={styles.card}>
          <legend>结算配置</legend>
          <div className={styles.grid}>
            <label className={styles.wide}>
              结算合约地址
              <input className="mono" spellCheck={false} autoComplete="off" value={draft.settlementAddress}
                onChange={(event) => updateDraft({ settlementAddress: event.currentTarget.value })} />
            </label>
            <label>
              结算网络
              <select value={draft.chainId} onChange={(event) => {
                const next = Number(event.currentTarget.value);
                if (isSupportedChainId(next)) updateDraft({ chainId: next });
              }}>
                {networks.map((network) => <option key={network.id} value={network.id}>{network.name}（{network.id}）</option>)}
              </select>
            </label>
            <div className={styles.wallet}>
              {canUseWallet ? (
                <>
                  <span className="mono">{wallet.address}</span>
                  <button type="button" className="secondary-button compact" onClick={() => void execute("switch")}>切换钱包网络</button>
                </>
              ) : (
                <span>{wallet.ready ? "请通过右上角登录钱包。" : "正在初始化钱包…"}</span>
              )}
            </div>
          </div>
        </fieldset>
        <fieldset disabled={!draftReady || activity !== null} className={styles.card}>
          <legend>合约操作</legend>
          <div className={styles.grid}>
            <label className={styles.wide}>
              选择方法
              <select value={operation.id} onChange={(event) => updateDraft({ operation: event.currentTarget.value })}>
                {operationGroups.map((group) => (
                  <optgroup key={group} label={group}>
                    {settlementOperations.filter((item) => item.group === group).map((item) => (
                      <option key={item.id} value={item.id}>{item.method.name}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {descriptions[operation.id] && <p className={`${styles.hint} ${styles.wide}`}>{descriptions[operation.id]}</p>}
            {operation.id === "send" && (
              <div className={`${styles.quickFill} ${styles.wide}`}>
                <button className="secondary-button compact" type="button" onClick={quickFill}>快速填写</button>
                <p className={styles.hint}>
                  只填空白参数，有效期为当前时间起 {SEND_DEBUG_VALIDITY_MINUTES} 分钟。随机 proof 仅供调试，无法通过业务验签。
                </p>
                {quickFillStatus && <p className={styles.hint} role="status">{quickFillStatus}</p>}
              </div>
            )}
            {operation.isToken && (
              <label className={styles.wide}>
                ERC-20 合约地址
                <input className="mono" spellCheck={false} value={draft.tokenAddress} placeholder="0x…"
                  onChange={(event) => updateDraft({ tokenAddress: event.currentTarget.value })} />
              </label>
            )}
            {fields.filter((field) => !field.group).map(renderField)}
            {tupleGroups.map((name) => (
              <fieldset key={name} className={`${styles.tuple} ${styles.wide}`}>
                <legend>{name}</legend>
                <div className={styles.grid}>{fields.filter((field) => field.group === name).map(renderField)}</div>
              </fieldset>
            ))}
          </div>
          <div className={styles.actions}>
            {operation.isRead ? (
              <button className="primary-button" type="button" disabled={!canUseWallet} onClick={() => void execute("read")}>查询</button>
            ) : (
              <>
                <button className="secondary-button" type="button" disabled={!canUseWallet} onClick={() => void execute("simulate")}>模拟交易</button>
                <button className="primary-button" type="button" disabled={!canUseWallet} onClick={() => void execute("send")}>在钱包中发起交易</button>
              </>
            )}
          </div>
          <p className={styles.hint}>{storageAvailable ? "当前标签页的草稿会在刷新后恢复。" : "浏览器无法保存草稿，刷新前请备份参数。"}</p>
        </fieldset>
      </form>
      {result && (
        <section className={styles.output} aria-live="polite" aria-label="执行结果">
          <p className={styles[result.status]}>{result.message}</p>
          {result.transaction && (
            <a className="mono" href={`${result.transaction.explorer}/tx/${result.transaction.hash}`} target="_blank" rel="noreferrer">
              {result.transaction.hash}
            </a>
          )}
          {result.details && <pre>{JSON.stringify(result.details, (_, value) => typeof value === "bigint" ? value.toString() : value, 2)}</pre>}
        </section>
      )}
    </section>
  );
}
