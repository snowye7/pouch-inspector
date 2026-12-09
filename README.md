# Pouch Inspector

一个独立的 Next.js 本地调试项目，用于直接从 BTTC 和 Pharos 链上查看 Safe 荷包信息：

- 先选择 BTTC 或 Pharos，再选择测试/正式荷包合约
- BTTC 保持使用 `199` 主网；Pharos 测试合约使用 Atlantic `688689`，正式合约预留 Pharos 主网 `1672`
- 读取 Safe owners、签名阈值、nonce、版本和原生币余额
- 检查当前 Allowance Module 是否已部署、是否被 Safe 启用
- 分页读取限额成员（delegates）
- 读取每个成员的 token、总额度、已用、剩余、重置周期、下次重置时间与 nonce
- 使用 Privy 连接 Safe owner 钱包
- 添加、删除 Safe owner（保持现有签名阈值）
- 开启、关闭 Allowance Module
- 添加、删除限额成员，新增或修改成员的代币限额与重置周期
- Safe owner 可从荷包转出三种已跟踪代币
- 限额成员可按每种代币的剩余额度直接转账
- 不调用 cpcash 后端、索引器或数据库

## 本地启动

```bash
cd safe-inspector
bun install
bun dev
```

打开 [http://localhost:3000](http://localhost:3000)，从左侧导航进入「小荷包」，依次选择链和荷包合约，再输入对应网络上的 Safe 地址即可查询。Pharos 正式链荷包合约尚未部署，页面中会显示为“待部署”。

也可以使用 npm：

```bash
npm install
npm run dev
```

## 配置

BTTC 配置保持不变；Pharos 网络、Safe、Token 和测试限额模块配置参考 `CPcash-test`。需要切换 RPC 或测试合约部署时，可在 `.env.local` 中覆盖对应变量。

支持的环境变量：

| 变量 | 用途 |
| --- | --- |
| `BTTC_MAINNET_RPC_URLS` | 199 RPC，多个地址用逗号分隔 |
| `PHAROS_TESTNET_RPC_URLS` | Pharos Atlantic 688689 RPC，多个地址用逗号分隔 |
| `PHAROS_MAINNET_RPC_URLS` | Pharos 主网 1672 RPC，多个地址用逗号分隔 |
| `SPENDING_LIMIT_MODULE_ADDRESS_199_TEST` | 覆盖测试合约的 199 Allowance Module 地址，默认 `0x16BCa101708E13Ba6e34fd6Fdc772eB16E979206` |
| `SPENDING_LIMIT_MODULE_ADDRESS_199_PRODUCTION` | 覆盖正式合约的 199 Allowance Module 地址，默认 `0xBCD21535627757363257A3fcbac8a28C5656c201` |
| `SPENDING_LIMIT_MODULE_ADDRESS_199` | 旧版变量，作为测试合约地址的兼容覆盖项 |
| `SPENDING_LIMIT_MODULE_ADDRESS_688689_TEST` | 覆盖 Pharos Atlantic 测试荷包合约，默认 `0x1f386cAD270CeED8C4E69AbC40f27bF839b571E2` |
| `NEXT_PUBLIC_PRIVY_APP_ID` | Privy 控制台中的公开 App ID；未配置时保持只读模式 |

RPC 会按顺序自动降级。并发 `eth_call` 使用 JSON-RPC batch，减少公共 RPC 的请求压力。

## 查询接口

页面使用本地 Route Handler：

```text
GET /api/inspect?address=0x...&chainId=688689&environment=test
```

`environment` 可选值为 `test`（测试合约）或 `production`（正式合约），省略时默认使用测试合约。Pharos 的环境必须与网络匹配：`688689 + test` 或 `1672 + production`。

返回 JSON 可直接用于接口调试。所有 bigint 都会序列化为十进制字符串，避免 JavaScript 精度丢失。

## 校验

```bash
bun run typecheck
bun run lint
bun run build
```

合约读取使用父项目中的同一组 ABI：

- Safe: `getOwners / getThreshold / nonce / VERSION / isModuleEnabled`
- Allowance Module: `getDelegates / getTokens / getTokenAllowance`

`getTokenAllowance` 的五项值按 `amount / spent / resetTimeMin / lastResetMin / nonce` 展示。

合约写入统一封装在 `lib/safe-contract.ts`，通过 Privy 提供的 EIP-1193 provider 和 viem 完成签名、发送及回执校验。当前写入流程支持签名阈值为 1 的 Safe；阈值大于 1 时页面保持只读并提示需要多签提案流程。
