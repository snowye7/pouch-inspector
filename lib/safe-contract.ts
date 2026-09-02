import type { EIP1193Provider } from "@privy-io/react-auth";
import {
  createPublicClient,
  createWalletClient,
  custom,
  encodeFunctionData,
  getAddress,
  parseUnits,
  toEventSelector,
  zeroAddress,
  type Address,
  type Hash,
  type Hex,
} from "viem";
import { allowanceModuleAbi, erc20Abi, safeAbi } from "./abis";
import {
  DEFAULT_SAFE_ENVIRONMENT,
  getChainConfig,
  getRpcTransport,
  type SafeEnvironment,
  type SupportedChainId,
} from "./chains";

const SENTINEL_ADDRESS = "0x0000000000000000000000000000000000000001" as Address;
const MAX_UINT96 = (1n << 96n) - 1n;
const MAX_UINT16 = (1n << 16n) - 1n;
const EXECUTION_SUCCESS_TOPIC = toEventSelector("ExecutionSuccess(bytes32,uint256)");
const EXECUTION_FAILURE_TOPIC = toEventSelector("ExecutionFailure(bytes32,uint256)");

export interface SafeContractOptions {
  chainId: SupportedChainId;
  environment?: SafeEnvironment;
  safeAddress: Address;
  signerAddress: Address;
  provider: EIP1193Provider;
}

interface AllowanceTarget {
  delegateAddress: Address;
  tokenAddress: Address;
}

export type SetAllowanceOptions = AllowanceTarget & {
  amount: string;
  decimals: number;
  resetTimeMinutes: number;
};

export type UpdateAllowanceAmountOptions = AllowanceTarget & {
  amount: string;
  decimals: number;
};

export type UpdateAllowanceResetOptions = AllowanceTarget & {
  resetTimeMinutes: number;
};

export interface TokenTransferOptions {
  tokenAddress: Address;
  recipientAddress: Address;
  amount: string;
  decimals: number;
}

/**
 * Client-side Safe writer backed by a Privy EIP-1193 wallet and viem.
 *
 * It intentionally executes only threshold-1 Safe transactions. Supporting a
 * threshold greater than one requires collecting and sorting multiple owner
 * signatures, which belongs in a dedicated multisig proposal flow.
 */
export class SafeContract {
  readonly safeAddress: Address;
  readonly allowanceModuleAddress: Address;

  private readonly signerAddress: Address;
  private readonly publicClient;
  private readonly walletClient;

  constructor(options: SafeContractOptions) {
    const config = getChainConfig(
      options.chainId,
      options.environment ?? DEFAULT_SAFE_ENVIRONMENT,
    );
    if (!config.allowanceModuleAddress) {
      throw new Error("Pharos 正式链荷包合约尚未部署。");
    }
    this.safeAddress = getAddress(options.safeAddress);
    this.signerAddress = getAddress(options.signerAddress);
    this.allowanceModuleAddress = config.allowanceModuleAddress;
    this.publicClient = createPublicClient({
      chain: config.chain,
      transport: getRpcTransport(options.chainId),
    });
    this.walletClient = createWalletClient({
      account: this.signerAddress,
      chain: config.chain,
      transport: custom(options.provider),
    });
  }

  async addOwner(owner: Address): Promise<Hash> {
    const owners = await this.getOwnersAndAssertExecutable();
    const normalizedOwner = getAddress(owner);
    if (owners.some((item) => item.toLowerCase() === normalizedOwner.toLowerCase())) {
      throw new Error("该地址已经是荷包拥有者。");
    }

    const threshold = await this.getThreshold();
    return this.executeSafeSelfCall(
      encodeFunctionData({
        abi: safeAbi,
        functionName: "addOwnerWithThreshold",
        args: [normalizedOwner, threshold],
      }),
    );
  }

  async removeOwner(owner: Address): Promise<Hash> {
    const owners = await this.getOwnersAndAssertExecutable();
    const normalizedOwner = getAddress(owner);
    const ownerIndex = owners.findIndex(
      (item) => item.toLowerCase() === normalizedOwner.toLowerCase(),
    );
    if (ownerIndex < 0) throw new Error("该地址不是荷包拥有者。");
    if (owners.length === 1) throw new Error("不能删除荷包的最后一个拥有者。");

    const currentThreshold = await this.getThreshold();
    const nextThreshold = currentThreshold > BigInt(owners.length - 1)
      ? BigInt(owners.length - 1)
      : currentThreshold;
    const previousOwner = ownerIndex === 0 ? SENTINEL_ADDRESS : owners[ownerIndex - 1];

    return this.executeSafeSelfCall(
      encodeFunctionData({
        abi: safeAbi,
        functionName: "removeOwner",
        args: [previousOwner, normalizedOwner, nextThreshold],
      }),
    );
  }

  async enableAllowanceModule(): Promise<Hash | undefined> {
    await this.getOwnersAndAssertExecutable();
    if (await this.isAllowanceModuleEnabled()) return undefined;
    return this.executeSafeSelfCall(
      encodeFunctionData({
        abi: safeAbi,
        functionName: "enableModule",
        args: [this.allowanceModuleAddress],
      }),
    );
  }

  async disableAllowanceModule(): Promise<Hash | undefined> {
    await this.getOwnersAndAssertExecutable();
    if (!(await this.isAllowanceModuleEnabled())) return undefined;
    const previousModule = await this.findPreviousModule(this.allowanceModuleAddress);
    return this.executeSafeSelfCall(
      encodeFunctionData({
        abi: safeAbi,
        functionName: "disableModule",
        args: [previousModule, this.allowanceModuleAddress],
      }),
    );
  }

  async addDelegate(delegate: Address): Promise<Hash> {
    await this.getOwnersAndAssertExecutable();
    return this.executeSafeCall(
      this.allowanceModuleAddress,
      encodeFunctionData({
        abi: allowanceModuleAbi,
        functionName: "addDelegate",
        args: [getAddress(delegate)],
      }),
    );
  }

  async removeDelegate(delegate: Address): Promise<Hash> {
    await this.getOwnersAndAssertExecutable();
    return this.executeSafeCall(
      this.allowanceModuleAddress,
      encodeFunctionData({
        abi: allowanceModuleAbi,
        functionName: "removeDelegate",
        args: [getAddress(delegate), true],
      }),
    );
  }

  async setAllowance(options: SetAllowanceOptions): Promise<Hash> {
    await this.getOwnersAndAssertExecutable();
    return this.writeAllowance(
      options.delegateAddress,
      options.tokenAddress,
      this.parseAllowanceAmount(options.amount, options.decimals),
      this.validateResetTime(options.resetTimeMinutes),
    );
  }

  async updateAllowanceAmount(options: UpdateAllowanceAmountOptions): Promise<Hash> {
    await this.getOwnersAndAssertExecutable();
    const current = await this.getTokenAllowance(options.delegateAddress, options.tokenAddress);
    return this.writeAllowance(
      options.delegateAddress,
      options.tokenAddress,
      this.parseAllowanceAmount(options.amount, options.decimals),
      Number(current[2]),
    );
  }

  async updateAllowanceReset(options: UpdateAllowanceResetOptions): Promise<Hash> {
    await this.getOwnersAndAssertExecutable();
    const current = await this.getTokenAllowance(options.delegateAddress, options.tokenAddress);
    return this.writeAllowance(
      options.delegateAddress,
      options.tokenAddress,
      current[0],
      this.validateResetTime(options.resetTimeMinutes),
    );
  }

  async transferTokenAsOwner(options: TokenTransferOptions): Promise<Hash> {
    await this.getOwnersAndAssertExecutable();
    if (getAddress(options.recipientAddress) === zeroAddress) throw new Error("收款地址不能是零地址。");
    const amount = this.parseTransferAmount(options.amount, options.decimals);
    const balance = await this.getTokenBalance(options.tokenAddress);
    if (balance < amount) throw new Error("荷包的代币余额不足。");

    return this.executeSafeCall(
      getAddress(options.tokenAddress),
      encodeFunctionData({
        abi: erc20Abi,
        functionName: "transfer",
        args: [getAddress(options.recipientAddress), amount],
      }),
    );
  }

  async transferTokenAsDelegate(options: TokenTransferOptions): Promise<Hash> {
    if (!(await this.isAllowanceModuleEnabled())) {
      throw new Error("该荷包尚未开启限额模块。");
    }
    if (getAddress(options.recipientAddress) === zeroAddress) throw new Error("收款地址不能是零地址。");

    const amount = this.parseTransferAmount(options.amount, options.decimals);
    const allowance = await this.getTokenAllowance(this.signerAddress, options.tokenAddress);
    const [allowanceAmount, spent, , , nonce] = allowance;
    if (nonce === 0n) throw new Error("当前钱包没有该代币的限额权限。");
    const remaining = allowanceAmount > spent ? allowanceAmount - spent : 0n;
    if (remaining < amount) throw new Error("可用限额不足。");
    const balance = await this.getTokenBalance(options.tokenAddress);
    if (balance < amount) throw new Error("荷包的代币余额不足。");

    const hash = await this.walletClient.writeContract({
      address: this.allowanceModuleAddress,
      abi: allowanceModuleAbi,
      functionName: "executeAllowanceTransfer",
      args: [
        this.safeAddress,
        getAddress(options.tokenAddress),
        getAddress(options.recipientAddress),
        amount,
        zeroAddress,
        0n,
        this.signerAddress,
        "0x",
      ],
      account: this.signerAddress,
    });
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`限额转账失败：${hash}`);
    return hash;
  }

  private getTokenBalance(tokenAddress: Address) {
    return this.publicClient.readContract({
      address: getAddress(tokenAddress),
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [this.safeAddress],
    });
  }

  private parseTransferAmount(amount: string, decimals: number) {
    const parsedAmount = parseUnits(amount, decimals);
    if (parsedAmount <= 0n) throw new Error("转账数量必须大于 0。");
    if (parsedAmount > MAX_UINT96) throw new Error("转账数量超出了合约可接受范围。");
    return parsedAmount;
  }

  private getTokenAllowance(delegateAddress: Address, tokenAddress: Address) {
    return this.publicClient.readContract({
      address: this.allowanceModuleAddress,
      abi: allowanceModuleAbi,
      functionName: "getTokenAllowance",
      args: [this.safeAddress, getAddress(delegateAddress), getAddress(tokenAddress)],
    });
  }

  private parseAllowanceAmount(amount: string, decimals: number) {
    const parsedAmount = parseUnits(amount, decimals);
    if (parsedAmount < 0n || parsedAmount > MAX_UINT96) {
      throw new Error("限额超出了合约 uint96 可接受范围。");
    }
    return parsedAmount;
  }

  private validateResetTime(resetTimeMinutes: number) {
    if (!Number.isInteger(resetTimeMinutes) || resetTimeMinutes < 0) {
      throw new Error("重置周期必须是大于或等于 0 的整数分钟数。");
    }
    if (BigInt(resetTimeMinutes) > MAX_UINT16) {
      throw new Error(`重置周期不能超过 ${MAX_UINT16.toString()} 分钟。`);
    }
    return resetTimeMinutes;
  }

  private writeAllowance(
    delegateAddress: Address,
    tokenAddress: Address,
    amount: bigint,
    resetTimeMinutes: number,
  ) {
    return this.executeSafeCall(
      this.allowanceModuleAddress,
      encodeFunctionData({
        abi: allowanceModuleAbi,
        functionName: "setAllowance",
        args: [
          getAddress(delegateAddress),
          getAddress(tokenAddress),
          amount,
          resetTimeMinutes,
          0,
        ],
      }),
    );
  }

  private async getOwnersAndAssertExecutable() {
    const [owners, threshold] = await Promise.all([this.getOwners(), this.getThreshold()]);
    if (!owners.some((owner) => owner.toLowerCase() === this.signerAddress.toLowerCase())) {
      throw new Error("当前钱包不是该荷包的拥有者。");
    }
    if (threshold !== 1n) {
      throw new Error(`该荷包需要 ${threshold.toString()} 个签名，当前页面仅支持单签 Safe 写入。`);
    }
    return owners;
  }

  private getOwners() {
    return this.publicClient.readContract({
      address: this.safeAddress,
      abi: safeAbi,
      functionName: "getOwners",
    }).then((owners) => owners.map((owner) => getAddress(owner)));
  }

  private getThreshold() {
    return this.publicClient.readContract({
      address: this.safeAddress,
      abi: safeAbi,
      functionName: "getThreshold",
    });
  }

  private isAllowanceModuleEnabled() {
    return this.publicClient.readContract({
      address: this.safeAddress,
      abi: safeAbi,
      functionName: "isModuleEnabled",
      args: [this.allowanceModuleAddress],
    });
  }

  private async findPreviousModule(moduleAddress: Address) {
    let cursor = SENTINEL_ADDRESS;
    for (let page = 0; page < 25; page += 1) {
      const [modules, next] = await this.publicClient.readContract({
        address: this.safeAddress,
        abi: safeAbi,
        functionName: "getModulesPaginated",
        args: [cursor, 100n],
      });
      const moduleIndex = modules.findIndex(
        (module) => module.toLowerCase() === moduleAddress.toLowerCase(),
      );
      if (moduleIndex >= 0) {
        return moduleIndex === 0 ? cursor : getAddress(modules[moduleIndex - 1]);
      }
      if (next.toLowerCase() === SENTINEL_ADDRESS.toLowerCase()) break;
      cursor = getAddress(next);
    }
    throw new Error("无法在 Safe 模块链表中定位当前限额模块。");
  }

  private executeSafeSelfCall(data: Hex) {
    return this.executeSafeCall(this.safeAddress, data);
  }

  private async executeSafeCall(to: Address, data: Hex): Promise<Hash> {
    const nonce = await this.publicClient.readContract({
      address: this.safeAddress,
      abi: safeAbi,
      functionName: "nonce",
    });
    const safeTransaction = {
      to,
      value: 0n,
      data,
      operation: 0,
      safeTxGas: 0n,
      baseGas: 0n,
      gasPrice: 0n,
      gasToken: zeroAddress,
      refundReceiver: zeroAddress,
    } as const;
    const transactionHash = await this.publicClient.readContract({
      address: this.safeAddress,
      abi: safeAbi,
      functionName: "getTransactionHash",
      args: [
        safeTransaction.to,
        safeTransaction.value,
        safeTransaction.data,
        safeTransaction.operation,
        safeTransaction.safeTxGas,
        safeTransaction.baseGas,
        safeTransaction.gasPrice,
        safeTransaction.gasToken,
        safeTransaction.refundReceiver,
        nonce,
      ],
    });
    const signature = await this.walletClient.signMessage({
      account: this.signerAddress,
      message: { raw: transactionHash },
    });
    const safeSignature = this.toSafeEthSignSignature(signature);

    const hash = await this.walletClient.writeContract({
      address: this.safeAddress,
      abi: safeAbi,
      functionName: "execTransaction",
      args: [
        safeTransaction.to,
        safeTransaction.value,
        safeTransaction.data,
        safeTransaction.operation,
        safeTransaction.safeTxGas,
        safeTransaction.baseGas,
        safeTransaction.gasPrice,
        safeTransaction.gasToken,
        safeTransaction.refundReceiver,
        safeSignature,
      ],
      account: this.signerAddress,
    });
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`Safe 交易失败：${hash}`);

    const topics = receipt.logs
      .filter((log) => log.address.toLowerCase() === this.safeAddress.toLowerCase())
      .map((log) => log.topics[0]);
    if (topics.includes(EXECUTION_FAILURE_TOPIC)) {
      throw new Error(`Safe 内部调用失败：${hash}`);
    }
    if (!topics.includes(EXECUTION_SUCCESS_TOPIC)) {
      throw new Error(`未找到 Safe 执行成功事件：${hash}`);
    }
    return hash;
  }

  private toSafeEthSignSignature(signature: Hex): Hex {
    const currentV = Number.parseInt(signature.slice(-2), 16);
    const normalizedV = currentV >= 27 ? currentV - 27 : currentV;
    if (normalizedV !== 0 && normalizedV !== 1) {
      throw new Error("钱包返回了无法识别的签名恢复位。");
    }
    const safeV = (normalizedV + 31).toString(16).padStart(2, "0");
    return `${signature.slice(0, -2)}${safeV}` as Hex;
  }
}
