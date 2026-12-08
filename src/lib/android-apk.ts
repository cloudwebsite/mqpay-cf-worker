/** 服务端解析 MqPay Android latest.json，供下载跳转与元数据接口使用。 */

export const ANDROID_REPO = 'cloudwebsite/mqpay-android';
export const ANDROID_DEFAULT_MIRROR = 'https://gh-proxy.com/';

export type AndroidLatest = {
  version_name?: string;
  tag?: string;
  mirrors?: string[];
  apk?: {
    name?: string;
    url?: string;
    size?: number;
    sha256?: string;
  };
};

export function proxied(mirror: string, url: string): string {
  return `${mirror.replace(/\/+$/, '')}/${url}`;
}

function manifestCandidates(): string[] {
  // 优先 Release latest：CI 发版会上传最新 latest.json；
  // main 分支上的同名文件常滞后，不能当首选。
  const release = `https://github.com/${ANDROID_REPO}/releases/latest/download/latest.json`;
  const raw = `https://raw.githubusercontent.com/${ANDROID_REPO}/main/latest.json`;
  return [
    proxied(ANDROID_DEFAULT_MIRROR, release),
    release,
    proxied(ANDROID_DEFAULT_MIRROR, raw),
    `https://cdn.jsdelivr.net/gh/${ANDROID_REPO}@main/latest.json`,
    raw,
  ];
}

export async function fetchAndroidLatest(): Promise<AndroidLatest> {
  let last = 'no manifest source';
  for (const url of manifestCandidates()) {
    try {
      const res = await fetch(url, { cf: { cacheTtl: 60, cacheEverything: true } });
      if (!res.ok) {
        last = `http ${res.status}`;
        continue;
      }
      const data = (await res.json()) as AndroidLatest;
      if (!data?.apk?.url?.trim()) {
        last = 'missing apk.url';
        continue;
      }
      return data;
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(last);
}

export function androidDownloadURL(info: AndroidLatest, preferMirror: boolean): string {
  const direct = (info.apk?.url ?? '').trim();
  if (!preferMirror) return direct;
  const mirror = (info.mirrors?.[0] || ANDROID_DEFAULT_MIRROR).trim() || ANDROID_DEFAULT_MIRROR;
  return proxied(mirror, direct);
}
