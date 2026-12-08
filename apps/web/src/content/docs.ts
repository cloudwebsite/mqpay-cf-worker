import type { DocParameter } from '@/components/docs/doc-ui';
import type { DocDefinition } from '@/pages/api-doc-page';

const baseRequest: DocParameter[] = [
  { label: '商户 ID', name: 'pid', type: 'Int', example: '1000', description: '后台「系统配置 → 密钥管理」里的商户 ID，安装时自动生成 10 位数字，可直接复制。' },
  { label: '支付方式', name: 'type', type: 'String', example: 'alipay', description: '支持 wxpay、alipay、rmbpay（不支持 qqpay）。' },
  { label: '商户订单号', name: 'out_trade_no', type: 'String', example: '202610290001', description: '商户系统内唯一的订单号，不允许重复。' },
  { label: '商品名称', name: 'name', type: 'String', example: 'VIP 会员', description: '展示在订单和支付页面中的商品名称。' },
  { label: '订单金额', name: 'money', type: 'String', example: '1.00', description: '单位为元，必须大于 0，最多两位小数。' },
  { label: '异步通知地址', name: 'notify_url', type: 'String', example: 'https://example.com/notify', description: '支付成功后接收平台异步通知。' },
  { label: '页面返回地址', name: 'return_url', type: 'String', example: 'https://example.com/return', description: '支付完成后用户浏览器跳转的地址。' },
  { label: '网站名称', name: 'sitename', type: 'String', required: false, example: '示例商城', description: '商户网站名称，可留空。' },
  { label: '业务参数', name: 'param', type: 'String', required: false, example: 'user_1001', description: '随订单保存的商户自定义参数。' },
  { label: '签名字符串', name: 'sign', type: 'String', example: '202cb962ac59075b964b07152d234b70', description: '参数排序拼接后，追加商户 KEY 计算 MD5。' },
  { label: '签名类型', name: 'sign_type', type: 'String', example: 'MD5', description: '固定为 MD5。' },
];

const pageExample = String.raw`import { createHash } from 'node:crypto';

const merchantId = process.env.PAY_PID;
const merchantKey = process.env.PAY_KEY;
if (!merchantId || !merchantKey) throw new Error('缺少支付配置');

export function createPaymentRedirect() {
  const params = {
    pid: merchantId,
    type: 'alipay',
    out_trade_no: '202610290001',
    name: 'VIP会员',
    money: '1.00',
    notify_url: 'https://example.com/notify',
    return_url: 'https://example.com/return',
    sitename: '示例商城',
  };

  const signString = Object.keys(params)
    .filter((key) => params[key] !== '')
    .sort()
    .map((key) => key + '=' + params[key])
    .join('&');
  const sign = createHash('md5').update(signString + merchantKey).digest('hex');
  const query = new URLSearchParams({ ...params, sign, sign_type: 'MD5' });

  return Response.redirect('https://你的域名/api/order/create?' + query, 302);
}`;

const apiExample = String.raw`import { createHash } from 'node:crypto';

const merchantId = process.env.PAY_PID;
const merchantKey = process.env.PAY_KEY;
if (!merchantId || !merchantKey) throw new Error('缺少支付配置');

const params = {
  pid: merchantId,
  type: 'wxpay',
  out_trade_no: '202610290002',
  name: 'VIP会员',
  money: '1.00',
  notify_url: 'https://example.com/notify',
  return_url: 'https://example.com/return',
  sitename: '示例商城',
  format: 'json',
};

const signString = Object.keys(params)
  .filter((key) => params[key] !== '')
  .sort()
  .map((key) => key + '=' + params[key])
  .join('&');
const sign = createHash('md5').update(signString + merchantKey).digest('hex');
const body = new URLSearchParams({ ...params, sign, sign_type: 'MD5' });

// 规范 JSON 下单：/api/order/create + format=json；插件常用 /mapi.php（响应字段略有不同）
const response = await fetch('https://你的域名/api/order/create', {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body,
});
const result = await response.json();
if (!response.ok || result.code !== 1) {
  throw new Error(result.msg || '创建订单失败');
}

const payPage = new URL(result.data.payPage, 'https://你的域名');
console.log({ orderId: result.data.orderId, payPage: payPage.toString() });

// 若走 /mapi.php：成功体为 trade_no / payurl / qrcode / urlscheme（无 data 包裹）
// await fetch('https://你的域名/mapi.php', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });`;

const notifyExample = String.raw`import { createHash, timingSafeEqual } from 'node:crypto';

const merchantKey = process.env.PAY_KEY;
if (!merchantKey) throw new Error('缺少支付配置');

export async function handleNotify(request) {
  const data = Object.fromEntries(new URL(request.url).searchParams);
  const receivedSign = (data.sign || '').toLowerCase();
  delete data.sign;
  delete data.sign_type;

  const signString = Object.keys(data)
    .filter((key) => data[key] !== '')
    .sort()
    .map((key) => key + '=' + data[key])
    .join('&');
  const calculatedSign = createHash('md5').update(signString + merchantKey).digest('hex');
  const validSign = receivedSign.length === calculatedSign.length &&
    timingSafeEqual(Buffer.from(receivedSign), Buffer.from(calculatedSign));

  if (!validSign || data.trade_status !== 'TRADE_SUCCESS') {
    return new Response('fail', { status: 200 });
  }

  // 按 out_trade_no 查询商户订单，核对金额并进行幂等入账。
  // 平台认纯文本 success（或 ok）；已处理的重复通知也应回 success。
  return new Response('success', { status: 200 });
}`;

const queryExample = String.raw`const orderId = '20261029120000123456';
const url = new URL('/api/order/status', 'https://你的域名');
url.searchParams.set('orderId', orderId);

const response = await fetch(url);
const result = await response.json();
if (!response.ok || result.code !== 1) {
  throw new Error(result.msg || '查询失败');
}

const { status, truemoney } = result.data;
console.log({ paid: status === 1 || status === 2, truemoney });

// 服务端查单（明文 pid + key，勿放浏览器）：
// GET https://你的域名/api.php?act=order&pid=1000&key=商户KEY&out_trade_no=202610290002
// 或 trade_no=平台订单号；列表 act=orders&page=1&limit=20`;

export const pageDoc: DocDefinition = {
  slug: 'doc',
  eyebrow: '易支付兼容 · 创建订单',
  title: '页面跳转支付',
  description:
    '易支付兼容网关：商户服务端签名后创建订单，将用户浏览器跳转到平台收银台，适合网页应用快速接入。',
  method: 'POST',
  endpoint: 'https://你的域名/api/order/create',
  aliases: [
    'https://你的域名/submit.php',
    'https://你的域名/submit',
  ],
  request: baseRequest,
  notes: [
    '易支付兼容网关常用地址：下单 /api/order/create（兼 /submit.php、/submit）；API 下单 /mapi.php；轮询 /api/order/status；服务端查单与运维 /api.php?act=order|orders|query|notify。',
    '浏览器表单提交或 URL 跳转均会创建订单，成功后平台返回 302 并跳转到收银台 /pay/{订单号}。',
    '签名前剔除 sign、sign_type 和所有空值参数，按参数名升序拼接为 key=value&key=value，再在末尾追加商户 KEY 计算 MD5。',
    'out_trade_no 必须唯一；重复订单号、错误签名或不可用支付通道都会返回下单失败。',
    '生产环境请使用 HTTPS，并始终在商户服务端完成签名，不要把商户 KEY 放到浏览器中。',
  ],
  code: pageExample,
};

export const apiDoc: DocDefinition = {
  slug: 'api',
  eyebrow: '易支付兼容 · 创建订单',
  title: 'API 接口支付',
  description:
    '易支付兼容：服务端拿到 JSON 后自行跳转收银台或出码。可用 create+format=json，或插件常用的 /mapi.php。',
  method: 'POST',
  endpoint: 'https://你的域名/api/order/create?format=json',
  aliases: [
    'https://你的域名/mapi.php',
    'https://你的域名/mapi',
  ],
  request: [
    ...baseRequest,
    { label: '响应格式', name: 'format', type: 'String', example: 'json', description: '仅 create 需要：传入 json 返回结构化数据；也可通过 Accept: application/json。mapi 始终返回 JSON，无需 format。' },
  ],
  response: [
    { label: '返回状态码', name: 'code', type: 'Int', example: '1', description: '1 为成功，0 为失败。' },
    { label: '返回信息', name: 'msg', type: 'String', example: '成功', description: '成功或失败的说明。' },
    { label: '平台订单号', name: 'data.orderId', type: 'String', example: '20261029120000123456', description: 'create+json：平台订单号。mapi 对应字段为顶层 trade_no。' },
    { label: '商户订单号', name: 'data.outTradeNo', type: 'String', example: '202610290002', description: 'create+json 字段；mapi 为顶层 out_trade_no。' },
    { label: '支付类型', name: 'data.payType', type: 'Int', example: '1', description: 'create+json：1 微信、2 支付宝、4 数字人民币。' },
    { label: '订单金额', name: 'data.price', type: 'String', example: '1.00', description: 'create+json 字段；mapi 为顶层 money。' },
    { label: '实际支付金额', name: 'data.reallyPrice', type: 'String', example: '1.01', description: '为区分并发订单，实际收款金额可能与订单金额不同（create+json）。' },
    { label: '收款码 / 收银台', name: 'data.payUrl', type: 'String', example: 'https://qr.alipay.com/...', description: 'create+json：收款码载荷或跳转信息。mapi 用 payurl（收银台 URL），另可能有 qrcode / urlscheme。' },
    { label: '支付页面', name: 'data.payPage', type: 'String', example: '/pay/20261029120000123456', description: 'create+json：收银台相对路径，拼接站点域名后可跳转。' },
  ],
  responseExample: String.raw`{
  "code": 1,
  "msg": "成功",
  "data": {
    "orderId": "20261029120000123456",
    "outTradeNo": "202610290002",
    "payType": 1,
    "price": "1.00",
    "reallyPrice": "1.00",
    "payUrl": "收款码内容",
    "isAuto": 1,
    "payPage": "/pay/20261029120000123456"
  }
}`,
  notes: [
    '发卡站 / 插件若只填网关域名，常会请求 /mapi.php 或 /submit.php；本站均已提供，勿只配置 create。',
    'format=json 也参与签名；示例先将它放入参数数组，再统一排序和计算签名。mapi 请求参数与 create 相同（含 pid、type、money、sign），始终返回 JSON。',
    'mapi 成功示例字段：code、msg、trade_no、out_trade_no、money、payurl，以及按通道填充的 qrcode 或 urlscheme。',
    'payPage 是相对路径，跳转前需要拼接当前站点域名；收银台完整路径形如 /pay/{订单号}。',
    'reallyPrice 是实际应收金额，对账和支付结果处理应以通知中的 really_money 为准。',
  ],
  code: apiExample,
};

export const resultDoc: DocDefinition = {
  slug: 'result',
  eyebrow: '易支付兼容 · 支付结果',
  title: '支付结果通知',
  description:
    '易支付兼容：支付成功后，平台向 notify_url 以 GET 查询串发送 MD5 签名通知；页面 return_url 也会携带同一组结果参数。',
  method: 'GET',
  endpoint: 'https://example.com/notify',
  aliases: [
    '补发通知：https://你的域名/api.php?act=notify&pid=&key=&trade_no=',
  ],
  request: [
    { label: '商户 ID', name: 'pid', type: 'Int', example: '1000', description: '订单对应的商户 ID（与下单时一致）。' },
    { label: '支付方式', name: 'type', type: 'String', example: 'alipay', description: 'wxpay、alipay 或 rmbpay。' },
    { label: '商户订单号', name: 'out_trade_no', type: 'String', example: '202610290001', description: '商户系统内部的订单号。' },
    { label: '平台订单号', name: 'trade_no', type: 'String', example: '20261029120000123456', description: '平台生成的订单号。' },
    { label: '支付状态', name: 'trade_status', type: 'String', example: 'TRADE_SUCCESS', description: '支付成功时固定为 TRADE_SUCCESS。' },
    { label: '订单金额', name: 'money', type: 'String', example: '1.00', description: '下单时提交的订单金额。' },
    { label: '实际支付金额', name: 'really_money', type: 'String', example: '1.01', description: '订单实际收款金额。' },
    { label: '商品名称', name: 'name', type: 'String', example: 'VIP 会员', description: '下单时提交的商品名称。' },
    { label: '网站名称', name: 'sitename', type: 'String', example: '示例商城', description: '下单时提交的网站名称。' },
    { label: '业务参数', name: 'param', type: 'String', required: false, example: 'user_1001', description: '下单时提交的自定义参数（若有）。' },
    { label: '签名字符串', name: 'sign', type: 'String', example: '202cb962ac59075b964b07152d234b70', description: '使用商户 KEY 对通知参数计算的 MD5。' },
    { label: '签名类型', name: 'sign_type', type: 'String', example: 'MD5', description: '固定为 MD5。' },
  ],
  notes: [
    '经 /api/order/create、/submit.php、/mapi.php 创建的订单，支付成功后均走本节 GET + MD5 通知。',
    '验签规则与下单一致：剔除 sign、sign_type 和空值，按参数名排序拼接，追加商户 KEY 后计算 MD5。',
    '只有验签成功且 trade_status 为 TRADE_SUCCESS 时才能处理商户订单，并根据 out_trade_no 做好幂等控制。',
    '处理成功后响应体只输出纯文本 success（也可 ok）。不要回 JSON code=1。其他响应或网络失败会进入重试。',
    '可用 /api.php?act=notify（明文 pid+key，仅服务端）对已支付订单补发通知。return_url 带同组参数，但不能作唯一入账依据。',
  ],
  code: notifyExample,
};

export const queryDoc: DocDefinition = {
  slug: 'chaorder',
  eyebrow: '易支付兼容 · 订单查询',
  title: '单笔订单查询',
  description:
    '易支付兼容：收银台轮询用 /api/order/status；商户服务端查单 / 列表 / 探活用 /api.php?act=…。',
  method: 'GET',
  endpoint: 'https://你的域名/api/order/status?orderId=20261029120000123456',
  aliases: [
    'https://你的域名/api.php?act=order&pid=&key=&trade_no=',
    'https://你的域名/api.php?act=order&pid=&key=&out_trade_no=',
    'https://你的域名/api.php?act=orders&pid=&key=&page=1&limit=20',
    'https://你的域名/api.php?act=query&pid=&key=',
    'https://你的域名/api（同 /api.php）',
  ],
  request: [
    { label: '平台订单号', name: 'orderId', type: 'String', example: '20261029120000123456', description: '轨 A：API 下单返回的订单号，或支付页 /pay/ 后的订单号；也可用 order_id。' },
  ],
  response: [
    { label: '返回状态码', name: 'code', type: 'Int', example: '1', description: '1 为查询成功，0 为失败。' },
    { label: '订单状态', name: 'data.status', type: 'Int', example: '1', description: '0 待支付、1 已支付、2 已支付但通知失败、3 已过期。' },
    { label: '实际支付金额', name: 'data.truemoney', type: 'String', example: '1.01', description: '订单实际应收金额。' },
    { label: '支付时间', name: 'data.payTime', type: 'Int', example: '1760000100', description: '支付时间戳，未支付时为 0。' },
    { label: '过期时间', name: 'data.expireAt', type: 'Int', example: '1760000400', description: '订单过期时间戳。' },
    { label: '服务器时间', name: 'data.now', type: 'Int', example: '1760000200', description: '查询时的平台服务器时间戳。' },
  ],
  responseExample: String.raw`{
  "code": 1,
  "data": {
    "status": 1,
    "truemoney": "1.00",
    "payTime": 1760000100,
    "expireAt": 1760000400,
    "now": 1760000200
  }
}`,
  notes: [
    '轨 A /api/order/status：供收银台或前端轮询，一般无需签名。',
    '轨 B /api.php：明文参数 pid + key（= 商户 KEY），仅服务端调用；act=order 查单，act=orders 分页列表（limit≤50），act=query 探活（余额等占位 0.00），act=notify 补发通知。',
    'act=refund、act=settle 明确不支持（免签无托管资金），会返回错误说明。',
    'status 为 1 或 2 都代表已经支付；2 表示商户异步通知尚未成功确认，不代表未付款。',
    '订单不存在或 orderId 为空时返回 code=0 和对应错误信息。入账仍应结合自身订单记录做幂等。',
  ],
  code: queryExample,
};
