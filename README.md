# Pouch Inspector

一个独立的 Next.js 本地调试项目，用于直接从 BTTC 链上查看 Safe 荷包信息：

- 支持 `1029` 测试链和 `199` 主链切换
- 读取 Safe owners、签名阈值、nonce、版本和 BTT 余额
- 检查当前 Allowance Module 是否已部署、是否被 Safe 启用
- 分页读取限额成员（delegates）
- 读取每个成员的 token、总额度、已用、剩余、重置周期、下次重置时间与 nonce
- 不调用 cpcash 后端、索引器或数据库

## 本地启动

```bash
cd safe-inspector
bun install
bun dev
```

打开 [http://localhost:3000](http://localhost:3000)。页面内置了一个 1029 链上样本，可直接点击测试完整的 Owner 与 Allowance 数据。

也可以使用 npm：

```bash
npm install
npm run dev
```

## 配置

默认 RPC 和限额模块地址沿用父项目 `cpcash-vue` 的当前配置。需要切换 RPC 或合约时：

```bash
cp .env.example .env.local
```

支持的环境变量：

| 变量 | 用途 |
| --- | --- |
| `BTTC_TESTNET_RPC_URLS` | 1029 RPC，多个地址用逗号分隔 |
| `BTTC_MAINNET_RPC_URLS` | 199 RPC，多个地址用逗号分隔 |
| `SPENDING_LIMIT_MODULE_ADDRESS_1029` | 1029 Allowance Module 地址 |
| `SPENDING_LIMIT_MODULE_ADDRESS_199` | 199 Allowance Module 地址 |

RPC 会按顺序自动降级。并发 `eth_call` 使用 JSON-RPC batch，减少公共 RPC 的请求压力。

## 查询接口

页面使用本地 Route Handler：

```text
GET /api/inspect?address=0x...&chainId=1029
```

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
