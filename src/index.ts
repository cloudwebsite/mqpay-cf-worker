import type { Env } from './lib/db';
import { adminAlias, primeAdminAlias } from './lib/db';
import { runCron } from './cron';
import { handleAdminApi } from './routes/api-admin';
import { handleAndroidDownload, handleAndroidLatest } from './routes/android-apk';
import { handleHome, handleStats } from './routes/home';
import { handleCheckOrder, handleOrderStatus, handlePayPage } from './routes/pay';
import {
  handleAppBind,
  handleAppHeartbeat,
  handleAppPush,
  handleAppUnbind,
} from './routes/app';
import { handleSetup } from './routes/setup';
import { handleQrCode, handleSitePage, handleUploadGet, isSitePage } from './routes/site';
import { handleSubmit } from './routes/submit';
import { handleApiPhp, handleMapi } from './routes/gateway';
import { json, readParams } from './lib/util';
import { injectAssetBase, loadSettings, rewriteAssetUrls, staticBase } from './lib/page';
import { loadAppMatchRules } from './modules/matchrules/matchrules';

/**
 * 返回后台 SPA 的外壳。
 *
 * 外壳是 assets 里的 /console/index.html，但只在后台入口路径下给出；
 * 不缓存（每次部署 hash 都会变，缓存住旧壳会白屏）。
 * 配了「静态资源地址」时，把 /console/ 的 JS/CSS/favicon 重写到 CDN，
 * 并把基址注入全局变量，供 bundle 内的懒加载 chunk 拼接 URL。
 */
async function serveSpa(env: Env, url: URL): Promise<Response> {
  const shell = await env.ASSETS.fetch(new URL('/console/index.html', url));
  const settings = await loadSettings(env);
  const base = staticBase(settings, env);
  const out = rewriteAssetUrls(injectAssetBase(await shell.text(), base), base);
  return new Response(out, {
    status: shell.status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/**
 * 路由表。App 监控协议与 go-api 对齐（/app/push|heartbeat|bind|unbind）。
 * 商户下单对外用 /api/order/create；/submit.php 仍保留。
 */
export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    // 首次初始化向导：只在没有任何管理员时可用，已初始化的实例一律 404。
    // 必须在后台路由之前判断（免得别名恰好是 setup 时被抢走）。
    if (path === '/setup') return handleSetup(req, env);

    // 后台 JSON API（新 SPA 用）：固定前缀 /api/admin，与后台别名无关。
    // 放在 primeAdminAlias 之前 —— 这个前缀不需要别名，省掉一次 config 查询。
    if (path === '/api/admin' || path.startsWith('/api/admin/')) {
      return handleAdminApi(req, env, path.slice('/api/admin'.length) || '/');
    }

    // App 公共匹配规则（与 go-api `/api/v1/public/app-match-rules` 字段对齐，含 dcep）
    if (path === '/api/v1/public/app-match-rules' && req.method === 'GET') {
      const rules = await loadAppMatchRules(env);
      return json(rules);
    }

    // env 里没配 ADMIN_ALIAS 时（开源版由 /setup 写入 config），这里才查一次库并缓存 60 秒；
    // 配了的话直接返回，不会产生查询。
    await primeAdminAlias(env);

    // 后台入口已经是 SPA（React + shadcn），外壳由 assets 提供。
    // 前端用 hash 路由，所以只需要一个入口路径，深链接形如 /别名/#/orders。
    const alias = adminAlias(env);

    // 构建产物目录本身不对外：知道 /console 就能打开登录页的话，
    // 「别名藏后台」这层遮挡就白做了。统一跳回别名入口。
    if (path === '/console' || path === '/console/index.html') {
      return Response.redirect(new URL(`/${alias}`, url).toString(), 302);
    }

    // 后台的所有路径都返回 SPA 外壳：前端用 hash 路由，路径本身不带语义。
    // 旧后台地址（/别名/system.passage/index 之类）同样落到 SPA 首页，
    // 不再渲染第三方 layui 模板 —— 旧页面已随模板一并移除。
    for (const prefix of new Set([`/${alias}`, '/admin'])) {
      if (path === prefix || path.startsWith(`${prefix}/`)) return serveSpa(env, url);
    }

    // 监控端（与 go-api 统一 App 协议）
    if (path.startsWith('/app/push/') && req.method === 'POST') {
      return handleAppPush(req, env, path.slice('/app/push/'.length), ctx);
    }
    if (path === '/app/heartbeat' && req.method === 'POST') return handleAppHeartbeat(req, env);
    if (path === '/app/bind' && req.method === 'POST') return handleAppBind(req, env);
    if (path === '/app/unbind' && req.method === 'POST') return handleAppUnbind(req, env);

    // 商户下单。三个地址指向同一个处理器：
    //   /api/order/create —— 对外文档用的规范地址，和 /api/order/status 成对（建单 / 查单）
    //   /submit.php、/submit —— 旧版 PHP 站的入口。不对外宣传，但保留着：
    //     已经按旧站写死的商户代码、以及从旧站迁移过来的人，不用改一行就能用
    if (path === '/api/order/create' || path === '/submit.php' || path === '/submit') {
      return handleSubmit(req, env);
    }
    if (path === '/mapi.php' || path === '/mapi') {
      return handleMapi(req, env);
    }
    if (path === '/api.php' || path === '/api') {
      return handleApiPhp(req, env);
    }

    // 支付页与订单状态
    if (path === '/checkOrder' || path === '/index/pay/checkOrder') {
      // foot.html 用 POST body 传 orderId，也兼容 query
      const p = req.method === 'POST' ? await readParams(req) : {};
      const orderId = p['orderId'] ?? url.searchParams.get('orderId') ?? '';
      return handleCheckOrder(env, orderId);
    }
    if (path === '/api/order/status') {
      return handleOrderStatus(env, url.searchParams.get('orderId') ?? '');
    }
    if (path.startsWith('/pay/') && path !== '/pay') {
      return handlePayPage(env, req, path.slice('/pay/'.length));
    }
    // 旧版的支付页入口是 /index/pay/page?trade_no=xxx，保留以兼容老链接
    if (path === '/index/pay/page') {
      return handlePayPage(env, req, url.searchParams.get('trade_no') ?? '');
    }

    // 二维码（旧版由 PHP 生成，这里用内置编码器）
    if (path === '/enQrcode') return handleQrCode(req);

    // 后台上传的图片
    if (path.startsWith('/upload/')) return handleUploadGet(env, path.slice('/upload/'.length));

    // 静态资源随 Worker 发布（public/static），由 assets 直接分发，正常不会走到这里。
    // 只有资源缺失时才回落：配了 RESOURCE_URL 就 302 过去兜底，没配直接 404
    // —— 之前这里对 undefined 调 .replace 会抛错，表现为 500。
    if (path.startsWith('/static/')) {
      const res = (env.RESOURCE_URL ?? '').replace(/\/+$/, '');
      if (res) return Response.redirect(`${res}${path}${url.search}`, 302);
      return json({ code: 404, msg: 'Not Found' }, 404);
    }
    // favicon 由 public/favicon.ico 提供（assets 分发），不再跳旧资源站

    // 最新监控 App：302 到 APK 安装包（默认镜像）；元数据供页面展示版本
    if (path === '/download/android' && req.method === 'GET') return handleAndroidDownload(req);
    if (path === '/api/android/latest' && req.method === 'GET') return handleAndroidLatest();

    // 健康检查 / 服务状态面板
    if (path === '/api/health') return json({ ok: true, ts: Math.floor(Date.now() / 1000) });
    if (path === '/__status') return handleHome(env);
    if (path === '/api/stats') return handleStats(env);

    // 站点前台页面（首页 / 文档 / 示例 / 查单）
    if (isSitePage(path)) return handleSitePage(req, env, path);

    return json({ code: 404, msg: 'Not Found' }, 404);
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runCron(env));
  },
} satisfies ExportedHandler<Env>;
