import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  APK_DOWNLOAD_DIRECT_PATH,
  APK_DOWNLOAD_PATH,
  resolveApkDownloads,
  type ApkDownloadLinks,
} from '@/lib/apk-download';
import { cn } from '@/lib/utils';

type Props = {
  className?: string;
  variant?: React.ComponentProps<typeof Button>['variant'];
  size?: React.ComponentProps<typeof Button>['size'];
  showDirect?: boolean;
  compact?: boolean;
};

export function ApkDownload({
  className,
  variant = 'outline',
  size = 'lg',
  showDirect = true,
  compact = false,
}: Props) {
  const [links, setLinks] = useState<ApkDownloadLinks>({
    version: null,
    name: null,
    primary: APK_DOWNLOAD_PATH,
    direct: APK_DOWNLOAD_DIRECT_PATH,
  });

  useEffect(() => {
    const ac = new AbortController();
    void resolveApkDownloads(ac.signal).then(setLinks);
    return () => ac.abort();
  }, []);

  const label = links.version ? `下载监控 App v${links.version}` : '下载监控 App';

  if (compact) {
    return (
      <a className={cn('transition-colors hover:text-slate-900', className)} href={links.primary} download>
        {links.version ? `下载 App v${links.version}` : '下载监控 App'}
      </a>
    );
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)}>
      <Button asChild size={size} variant={variant}>
        <a href={links.primary} download>
          <Download />
          {label}
        </a>
      </Button>
      {showDirect ? (
        <a
          className="text-sm text-slate-500 underline-offset-4 hover:text-slate-900 hover:underline"
          href={links.direct}
          download
        >
          直连下载
        </a>
      ) : null}
    </div>
  );
}
