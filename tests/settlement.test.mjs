import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeFunctionData, defineChain, encodeErrorResult, encodeFunctionResult, getAddress, keccak256, stringToHex } from "viem";
import abi from "../lib/settlement-abi.json" with { type: "json" };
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
  settlementChainOptions,
  settlementErrorMessage,
  settlementOperations,
} from "../lib/settlement.ts";

const account = "0x" + "11".repeat(20);
const localToken = "0x" + "22".repeat(20);
const receiver = "0x" + "33".repeat(20);
const transferId = "0x" + "aa".repeat(32);
const tronUsdt = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
const tronPayload = "a614f803b6fd780986a42c78ec9c7f77e6ded13c";
const tronAbiAddress = getAddress("0x" + tronPayload);
const largeAmount = "9007199254740995999";

function call(id, values = {}) {
  const operation = getSettlementOperation(id);
  const request = buildSettlementCall(operation, {
    settlementAddress: DEFAULT_SETTLEMENT_ADDRESS,
    tokenAddress: localToken,
    values,
  }, account);
  return { ...request, ...decodeFunctionData({ abi: operation.abi, data: request.data }) };
}

function sendValues(overrides = {}) {
  return {
    0: transferId, 1: localToken, 2: largeAmount, 3: "728126428", 4: tronUsdt,
    5: "0x41" + "33".repeat(20), 6: "100", 7: "0", 8: "2000000000", 9: "0x1234",
    ...overrides,
  };
}

test("exposes all ABI methods and the five ERC-20 shortcuts", () => {
  assert.deepEqual(
    settlementOperations.filter((operation) => !operation.isToken).map((operation) => operation.id),
    abi.filter((entry) => entry.type === "function").map((entry) => entry.name),
  );
  assert.equal(settlementOperations.filter((operation) => operation.isToken).length, 5);
});

test("normalizes TRON destinations and preserves large integer values in send calldata", () => {
  const encoded = call("send", sendValues());
  assert.equal(encoded.to, DEFAULT_SETTLEMENT_ADDRESS);
  assert.equal(encoded.args[2], BigInt(largeAmount));
  assert.equal(encoded.args[4], tronAbiAddress);
  assert.equal(encoded.args[5], receiver);
  assert.equal(call("send", sendValues({ 4: "41" + tronPayload, 5: tronUsdt })).args[5], tronAbiAddress);
  assert.equal(call("send", sendValues({ 4: localToken, 5: receiver })).args[4], localToken);
});

test("hashes the original business ID consistently across send, lookup, refund and confirmation", () => {
  const order = " 订单-AbC ";
  const encoded = keccak256(stringToHex(order));
  assert.equal(encodeSettlementTransferId(order, "business"), encoded);
  assert.notEqual(encodeSettlementTransferId(order.trim(), "business"), encoded);
  assert.equal(call("send", sendValues({ 0: order })).args[0], encoded);
  assert.deepEqual(call("transfers", { 0: order }).args, [encoded]);
  assert.deepEqual(call("refund", { 0: order, 1: "5" }).args, [encoded, 5n]);
  assert.equal(call("confirmDelivery", { 0: order, 1: transferId }).args[0], encoded);
  assert.equal(encodeSettlementTransferId(` ${transferId} `, "business"), transferId);
  assert.throws(() => encodeSettlementTransferId("  ", "business"), /请填写 transferId/);
  assert.throws(() => call("confirmDelivery", { 0: order, 1: "delivery-tx" }), /deliveryTxId.*bytes32/);
});

test("quick fill produces valid debug bytes and an expiry ten minutes from now", () => {
  const operation = getSettlementOperation("send");
  const now = 1_800_000_000_750;
  const values = sendValues({ 0: "", 7: "", 8: "", 9: "" });
  const generated = fillSendDebugFields(operation, values, now);
  assert.deepEqual(Object.keys(generated).sort(), ["0", "7", "8", "9"]);
  assert.match(generated[0], /^0x[0-9a-f]{64}$/);
  assert.match(generated[9], /^0x[0-9a-f]{130}$/);
  assert.equal(generated[7], "0");
  assert.equal(generated[8], "1800000600");
  assert.notEqual(fillSendDebugFields(operation, values, now)[0], generated[0]);

  const filled = { ...values, ...generated };
  const encoded = call("send", filled);
  assert.equal(encoded.args[0], generated[0]);
  assert.equal(encoded.args[8], 1_800_000_600n);
  assert.equal(encoded.args[9], generated[9]);
  assert.deepEqual(fillSendDebugFields(operation, filled, now + 1000), {});
});

test("quick fill preserves existing quote fields and never runs for other methods", () => {
  const operation = getSettlementOperation("send");
  const values = sendValues({ 0: "Quote-ID", 7: "2", 8: " 2000000000 ", 9: "0x1234" });
  assert.deepEqual(fillSendDebugFields(operation, values), {});
  const generated = fillSendDebugFields(operation, { ...values, 9: " " });
  assert.deepEqual(Object.keys(generated), ["9"]);
  assert.deepEqual(fillSendDebugFields(getSettlementOperation("release"), {}), {});
});

test("keeps XBlock release IDs in ASCII bytes32 for both release and released", () => {
  const order = "XBLOCK-" + "1234567890123456789012345";
  const encoded = "0x" + Buffer.from(order, "ascii").toString("hex");
  const values = {
    0: order, "1.0": "199", "1.1": transferId, "1.2": localToken, "1.3": receiver, "1.4": "10",
  };
  assert.equal(call("release", values).args[0], encoded);
  assert.deepEqual(call("released", { 0: order }).args, [encoded]);
  assert.equal(call("send", sendValues({ 0: order })).args[0], keccak256(stringToHex(order)));
});

test("offers only the ten supported business chains and encodes their IDs", () => {
  assert.deepEqual(Object.fromEntries(settlementChainOptions.map(({ name, id }) => [name, id])), {
    eth: 1, eth_test: 11155111, tron: 728126428, tron_test: 3448148188, bsc: 56,
    bsc_test: 97, btt: 199, btt_test: 1029, pros: 1672, pros_test: 688689,
  });
  assert.equal(getSettlementChainOption(" 000199 ")?.name, "btt");
  assert.equal(getSettlementChainOption("195"), undefined);
  for (const { id } of settlementChainOptions) {
    assert.equal(call("send", sendValues({ 3: String(id) })).args[3], BigInt(id));
  }
  assert.equal(getSettlementFields(getSettlementOperation("send")).find((field) => field.key === "3")?.chainLabel, "目标链");
  assert.equal(getSettlementFields(getSettlementOperation("release")).find((field) => field.key === "1.0")?.chainLabel, "来源链");
  assert.throws(() => call("send", sendValues({ 3: "" })), /请选择目标链/);
  assert.throws(() => call("send", sendValues({ 3: "195" })), /请选择目标链/);
});

test("rejects corrupted TRON addresses and keeps local addresses EVM-only", () => {
  assert.throws(() => call("send", sendValues({ 4: tronUsdt.slice(0, -1) + "u" })), /TRON 地址校验失败/);
  assert.throws(() => call("send", sendValues({ 1: tronUsdt })), /token 请填写有效的 EVM 地址/);
  assert.throws(() => call("send", sendValues({ 7: "256" })), /uint8/);
  assert.throws(() => call("send", sendValues({ 0: "0x01" })), /bytes32/);
});

test("encodes nested deposits, address lists, flags and payable values", () => {
  const sourceHash = "0x" + "bb".repeat(32);
  const release = call("release", {
    0: transferId, "1.0": "728126428", "1.1": sourceHash, "1.2": localToken, "1.3": receiver, "1.4": "100",
  });
  assert.deepEqual(release.args, [transferId, {
    sourceChainId: 728126428n, sourceTxHash: sourceHash, token: localToken, receiver, amount: 100n,
  }]);
  const releaseFromTestnet = call("release", {
    0: transferId, "1.0": "3448148188", "1.1": sourceHash, "1.2": localToken, "1.3": receiver, "1.4": "100",
  });
  assert.equal(releaseFromTestnet.args[1].sourceChainId, 3448148188n);
  assert.deepEqual(call("addAdmins", { 0: account + ", " + receiver }).args, [[account, receiver]]);
  assert.deepEqual(call("setTokenSupported", { 0: localToken, 1: "false" }).args, [localToken, false]);
  assert.equal(call("upgradeToAndCall", { 0: receiver, 1: "0x", value: "25" }).value, 25n);
});

test("uses the selected settlement as spender for approval and allowance", () => {
  const approval = call("erc20.approve", { 1: largeAmount });
  assert.equal(approval.to, localToken);
  assert.deepEqual(approval.args, [DEFAULT_SETTLEMENT_ADDRESS, BigInt(largeAmount)]);
  assert.deepEqual(call("erc20.allowance").args, [account, DEFAULT_SETTLEMENT_ADDRESS]);
  assert.deepEqual(getSettlementFields(getSettlementOperation("erc20.approve")).map((field) => field.name), ["amount"]);
});

test("decodes order results and contract errors", () => {
  const operation = getSettlementOperation("transfers");
  const data = encodeFunctionResult({
    abi, functionName: "transfers", result: [account, 1, localToken, BigInt(largeAmount)],
  });
  assert.deepEqual(decodeSettlementResult(operation, data), {
    payer: account, status: 1, token: localToken, amount: BigInt(largeAmount),
  });
  const error = new Error("Reverted", {
    cause: Object.assign(new Error("RPC"), { data: encodeErrorResult({ abi, errorName: "NotPending" }) }),
  });
  assert.equal(settlementErrorMessage(error, operation), "NotPending");
});

test("uses the project's EIP-1193 connection and refuses a stale wallet chain or account", async () => {
  const chain = defineChain({
    id: 199, name: "BTTC",
    nativeCurrency: { name: "BitTorrent", symbol: "BTT", decimals: 18 },
    rpcUrls: { default: { http: ["http://localhost"] } },
  });
  const provider = (chainId, signer) => ({
    async request({ method }) {
      if (method === "eth_chainId") return chainId;
      if (method === "eth_accounts") return [signer];
      throw new Error(method);
    },
  });
  const { writer } = await getSettlementClients(chain, { address: account, provider: provider("0xc7", account) });
  assert.equal(writer.account.address, account);
  await assert.rejects(getSettlementClients(chain, { address: account, provider: provider("0xa8231", account) }), /请切换到链 199/);
  await assert.rejects(getSettlementClients(chain, { address: account, provider: provider("0xc7", receiver) }), /钱包账户已变化/);
});
