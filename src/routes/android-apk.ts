import { fetchAndroidLatest, androidDownloadURL } from '../lib/android-apk';
import { json } from '../lib/util';

/** GET /api/android/latest */
export async function handleAndroidLatest(): Promise<Response> {
  try {
    const info = await fetchAndroidLatest();
    const direct = androidDownloadURL(info, false);
    const mirrored = androidDownloadURL(info, true);
    return json({
      version_name: info.version_name ?? '',
      tag: info.tag ?? '',
      apk: {
        name: info.apk?.name ?? '',
        size: info.apk?.size ?? 0,
        sha256: info.apk?.sha256 ?? '',
        url: direct,
      },
      download_url: mirrored,
      download_url_direct: direct,
      mirrors: info.mirrors ?? [],
    });
  } catch {
    return json({ error: 'apk_manifest_unavailable' }, 502);
  }
}

/** GET /download/android —— 302 到最新 APK；?direct=1 跳过镜像。 */
export async function handleAndroidDownload(req: Request): Promise<Response> {
  try {
    const info = await fetchAndroidLatest();
    const preferMirror = new URL(req.url).searchParams.get('direct') !== '1';
    const target = androidDownloadURL(info, preferMirror);
    return new Response(null, {
      status: 302,
      headers: {
        Location: target,
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return json({ error: 'apk_manifest_unavailable' }, 502);
  }
}
