# MqPay CF Worker · 免签支付（Cloudflare Workers + D1）

**MqPay CF Worker** 是跑在 **Cloudflare Workers** 上的 **免签支付网关**：零 VPS、D1 存数据，提供 **易支付兼容** 下单 / 查单 / 异步通知，以及微信、支付宝、**数字人民币** 个人收款码匹配。适合个人站、轻量商户、发卡站只填网关域名即可对接的场景。

配套监控端：[mqpay-android](https://github.com/cloudwebsite/mqpay-android) · 自建 Go 后端：[mqpay-api](https://github.com/cloudwebsite/mqpay-api)

---

## 介绍

想在 **Cloudflare 上一键部署免签支付**、不想维护服务器？本仓提供：

- 前台接入站（易支付文档页 / 支付体验 / 查单）
- 管理后台（设备、收款码、订单、匹配规则）
- 监控端协议（心跳、到账推送、绑定）
- 易支付风格路径：`/api/order/create`、`/submit.php`、`/mapi.php`、`/api.php?act=…`

> 个人收款码通知入账方案，不是官方商户接口。请遵守当地法规与支付服务商规则。

## 核心特性

- ☁️ **边缘部署** — Workers 一键上线，无需自备服务器  
- 💳 **易支付兼容** — 页面跳转下单、JSON/`mapi` API 下单、GET+MD5 回调  
- 📱 **设备到账** — App 心跳与推送；支持 Legacy 与 Unified 双协议  
- 💴 **三通道** — 微信 / 支付宝 / 数字人民币（`rmbpay`）  
- 🧾 **订单保障** — 超时关单、回调重试、孤儿单人工核对  
- 🧩 **匹配规则** — 后台可编辑关键词 / 包名（含数币），公共接口下发给 App  
- 🎨 **双前端** — 商户接入站 + 管理后台（React）

## 一键部署到 Cloudflare Workers

> 👇 **点击下方按钮**，跳转 Cloudflare 控制台完成自动部署（无需本地环境）。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/cloudwebsite/mqpay-cf-worker)

点击按钮后按提示创建 D1（库名建议 `mqpay`），并确认 `wrangler.jsonc` 中 D1 的 `database_id` 保持注释，由部署流程写入绑定。`migrations_dir` 已配置：部署时会自动应用迁移建表。

| 项 | 说明 |
| --- | --- |
| D1 | 绑定名 `DB`；部署向导创建即可；表结构在 `migrations/` |
| 后台入口 | 首次访问 `/setup`：空库会自动建表，再设置管理员与通讯密钥 |
| 自定义域名 | 在 Workers 控制台绑定；监控端固定走 HTTPS |

### 部署完成后

1. 打开 `https://你的Workers域名/setup`（空库会自动建表），完成管理员初始化。  
2. 登录后台（路径以 setup 时填写的别名为准）。  
3. 在 **设备与收款码** 添加收款码；在 **匹配规则** 确认含数字人民币包名。  
4. 用 [mqpay-android](https://github.com/cloudwebsite/mqpay-android) 扫码绑定设备，小额试付验证到账与商户回调。

> 💡 一键部署请保持仓库根目录 `wrangler.jsonc` 里 D1 的 `database_id` 为注释状态。本地开发请另建 `wrangler.local.jsonc`（已 gitignore），勿把线上 `database_id` 提交进仓。**不必**再手跑 `wrangler d1 execute … --file=schema.sql`。

### 更新版本

一键部署会在你的账号下生成独立仓库；之后可用本仓 `main` 合并更新，或本机：

```bash
pnpm install
pnpm admin:build && pnpm web:build
pnpm deploy
```

## 本地开发

环境：Node.js 22+ · pnpm 9+ · Wrangler

```bash
pnpm install
cp wrangler.example.jsonc wrangler.local.jsonc
# 编辑 wrangler.local.jsonc：填入 `pnpm db:create` / wrangler d1 create mqpay 得到的 database_id
pnpm db:local          # wrangler d1 migrations apply（本地）
pnpm admin:build && pnpm web:build
pnpm dev
```

常用：

```bash
pnpm test              # 类型检查与核心校验
pnpm run deploy        # 构建前端 → 远程迁移 → 部署（读 wrangler.local.jsonc）
```

`pnpm` 脚本通过 `scripts/cfg.mjs` 优先选用 `wrangler.local.jsonc`，避免覆盖一键部署用的 `wrangler.jsonc`。

## 支付渠道

| type | 文案 | 易支付别名 |
| --- | --- | --- |
| 1 | 微信 | `wxpay` |
| 2 | 支付宝 | `alipay` |
| 4 | 数字人民币 | `rmbpay` |

> 不支持 QQ 钱包（无收款码/监控匹配）；`qqpay` / `type=3` 会被拒绝。

## 易支付兼容文档（发卡站 / 插件对接）

| 文档 | 说明 |
| --- | --- |
| [`docs/易支付兼容.md`](./docs/易支付兼容.md) | 签名、字段、`mapi` / `api.php`、异步通知成功体 |
| `/doc.html` · `/api.html` · `/result.html` · `/chaorder.html` | 站点在线 API 文档（部署后访问） |

规范下单：`/api/order/create`（兼容 `/submit.php`、`/submit`）；API 下单：`/mapi.php`；查单：`/api/order/status` 与 `/api.php?act=order`。

## 仓库与 CI

- 仓库：`cloudwebsite/mqpay-cf-worker`
- 无强制 GitHub Build：源码仓即可；本机 `pnpm deploy`。可选：`.github/workflows/update-mqpay.yml` 供实例仓同步上游  
- 生产 `wrangler deploy` 用本机或密钥流水线，不在 CI 自动推生产  

## 关键词（便于检索）

Cloudflare Workers 免签支付、D1 易支付网关、个人收款码 Workers 部署、发卡站易支付对接、微信支付宝数币收款监听、零服务器支付接口、mapi submit 兼容。

## 赞赏支持

如果项目对你有帮助，欢迎微信扫码赞赏（自愿，不影响功能使用）。

<p align="center">
  <img src="./赞赏码.png" alt="微信赞赏码" width="240" />
</p>

## Issues

使用中遇到问题、部署报错或功能建议，请到本仓开 [Issues](https://github.com/cloudwebsite/mqpay-cf-worker/issues)：

- 尽量写清 Workers 域名环境、复现步骤与相关日志（勿贴密钥 / `database_id` 以外的机密）
- 提问前可先搜是否已有同类 Issue

## 免责声明

MqPay 非官方支付接口；仅限授权设备；请合法合规自用，风险自担。请遵守所在地法律法规及支付服务商规则。管理后台首次使用支付与交易相关功能前须确认合规声明。
