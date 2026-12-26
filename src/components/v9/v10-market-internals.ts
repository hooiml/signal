import type { MarketInternalItem, MarketInternalsPayload } from '@/app/api/signals/internals/route';

type Market = MarketInternalsPayload['market'];
type Reading = {
    readonly status: 'loading' | 'ready' | 'stale' | 'failed';
    readonly data: MarketInternalsPayload | null;
};

// updatedAt is the route's cache-fill start, not the observation date of any chart.
const freshFor = 15 * 60_000;
const keepFor = 60 * 60_000;
const series = {
    US: ['credit', 'breadth', 'safe_haven'],
    MY: ['klci_trend', 'myr_fx', 'global_credit'],
};

function validItem(item: MarketInternalItem, market: Market) {
    return series[market].includes(item?.id)
        && [item.name, item.subtitle, item.description, item.latestLabel, item.baselineLabel].every(text => typeof text === 'string')
        && ['up', 'down', 'neutral'].includes(item.tone)
        && Array.isArray(item.points) && item.points.length > 0 && item.points.length <= 60
        && item.points.every(point => typeof point?.date === 'string' && Number.isFinite(Date.parse(point.date))
            && Number.isFinite(point.value) && (point.baseline === null || Number.isFinite(point.baseline)));
}

function createReader(market: Market) {
    const listeners = new Set<() => void>();
    let reading: Reading = { status: 'loading', data: null };
    let pending: Promise<void> | undefined;
    let expiry: ReturnType<typeof setTimeout>;
    let discard: ReturnType<typeof setTimeout>;
    let checkedAt = 0;

    function publish(status: Reading['status'], data = reading.data) {
        reading = { status, data };
        listeners.forEach(notify => notify());
    }

    function reconcileAge() {
        if (!reading.data) return;
        const age = Date.now() - checkedAt;
        if (age >= keepFor) {
            publish(reading.status === 'loading' ? 'loading' : 'failed', null);
        } else if (age >= freshFor && reading.status === 'ready') {
            publish('stale');
        }
    }

    function reconcileVisibleAge() {
        if (document.visibilityState === 'visible') reconcileAge();
    }

    async function request() {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20_000);
        try {
            const response = await fetch(`/api/signals/internals?market=${market}`, { signal: controller.signal });
            if (!response.ok) throw new Error('Internals request failed');
            const body = await response.json() as { success?: boolean; data?: MarketInternalsPayload };
            const data = body?.data;
            const now = Date.now();
            const started = typeof data?.updatedAt === 'string' ? Date.parse(data.updatedAt) : NaN;
            if (body?.success !== true || data?.market !== market || data.available !== true
                || !Number.isFinite(started) || started < checkedAt || started > now + 60_000 || now - started >= keepFor
                || !Array.isArray(data.items) || !data.items.length || data.items.length > series[market].length
                || !data.items.every(item => validItem(item, market))
                || new Set(data.items.map(item => item.id)).size !== data.items.length) {
                throw new Error('Internals unavailable');
            }
            clearTimeout(expiry);
            clearTimeout(discard);
            checkedAt = Math.min(started, now);
            const remaining = checkedAt + freshFor - now;
            if (remaining > 0) expiry = setTimeout(reconcileAge, remaining);
            discard = setTimeout(reconcileAge, checkedAt + keepFor - now);
            publish(remaining > 0 ? 'ready' : 'stale', data);
        } catch {
            publish('failed', Date.now() - checkedAt < keepFor ? reading.data : null);
        } finally {
            clearTimeout(timeout);
        }
    }

    function load() {
        reconcileAge();
        if (pending) return pending;
        if (reading.status === 'ready') return;
        pending = Promise.resolve().then(request).finally(() => { pending = undefined; });
        publish('loading');
        return pending;
    }

    return {
        load,
        snapshot: () => reading,
        // Copy can run before the browser delivers a resume event or an overdue timer.
        freshData: () => reading.status === 'ready' && Date.now() - checkedAt < freshFor ? reading.data : null,
        subscribe(notify: () => void) {
            if (!listeners.size) {
                document.addEventListener('visibilitychange', reconcileVisibleAge);
                window.addEventListener('pageshow', reconcileAge);
            }
            listeners.add(notify);
            reconcileAge();
            return () => {
                listeners.delete(notify);
                if (!listeners.size) {
                    document.removeEventListener('visibilitychange', reconcileVisibleAge);
                    window.removeEventListener('pageshow', reconcileAge);
                }
            };
        },
    };
}

// Client document only. A short-lived read can finish across a Market unmount.
export const marketInternals = { US: createReader('US'), MY: createReader('MY') };
