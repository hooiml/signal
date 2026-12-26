import { scoreUrl } from '@/components/shared/workspace-read';
import { firstRouteValue, marketRouteConfig } from '@/lib/legacy-routes';
import { DEFAULT_SIGNAL_CONFIG, NEWS_DEFAULT_KEY, SIGNAL_CONFIG_KEY } from '@/lib/signal-config';
import { resolveV9View } from '@/lib/v9-view';
import SignalV9Page from '../v9/page';

export { metadata } from '../v9/page';
export const dynamic = 'force-dynamic';

// The browser can start the same public request before the workspace bundle
// executes. Leave ambiguous preferences to the regular, storage-aware reader.
// Only constant keys appear in this script. React escapes the URL separately.
const scoreHint = `(() => {
  const script = document.currentScript;
  if (!script || document.readyState !== 'loading' || document.prerendering || !navigator.onLine) return;
  if (!script.hasAttribute('data-explicit')) {
    try {
      if (localStorage.getItem(${JSON.stringify(SIGNAL_CONFIG_KEY)}) !== null ||
          localStorage.getItem(${JSON.stringify(NEWS_DEFAULT_KEY)}) !== null) return;
    } catch { return; }
  }
  const link = document.createElement('link');
  link.rel = 'preload';
  link.as = 'fetch';
  link.crossOrigin = 'anonymous';
  link.href = script.dataset.score;
  document.head.append(link);
})();`;

export default async function SignalV10Page(props: Parameters<typeof SignalV9Page>[0]) {
    const params = await props.searchParams;
    const get = (name: string) => firstRouteValue(params[name]) ?? null;
    const market = resolveV9View(get('view'), get('ticker')) === 'market';
    const config = marketRouteConfig({ get });
    const explicit = config.market && config.mode && config.enableSocial !== undefined;
    return <>
        {market && <script data-score={scoreUrl({ ...DEFAULT_SIGNAL_CONFIG, ...config })}
            data-explicit={explicit || undefined} dangerouslySetInnerHTML={{ __html: scoreHint }} />}
        <SignalV9Page {...props} />
    </>;
}
