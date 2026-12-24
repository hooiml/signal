export type MarketMode = 'standard' | 'contrarian';
export type MarketRegion = 'US' | 'MY';
export interface SignalConfig {
    mode: MarketMode;
    market: MarketRegion;
    enableSocial: boolean;
}

export const SIGNAL_CONFIG_KEY = 'signal-dashboard-config';
// Older clients require exactly three fields in SIGNAL_CONFIG_KEY.
export const NEWS_DEFAULT_KEY = 'signal-v10-my-news';
export const SIGNAL_CONFIG_CHANGE_EVENT = 'signal:signal-config-change';
export const DEFAULT_SIGNAL_CONFIG: SignalConfig = { mode: 'standard', market: 'US', enableSocial: true };

export const isSignalConfig = (value: unknown): value is SignalConfig => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const config = value as Partial<SignalConfig>;
    return Object.keys(value).length === 3 && Object.keys(value).every(key => ['mode', 'market', 'enableSocial'].includes(key))
        && (config.mode === 'standard' || config.mode === 'contrarian')
        && (config.market === 'US' || config.market === 'MY')
        && typeof config.enableSocial === 'boolean';
};

/** Reading never repairs storage. Only an explicit user change may replace it. */
export function readSignalConfig(): { config: SignalConfig; error: string } {
    let raw: string | null;
    try { raw = window.localStorage.getItem(SIGNAL_CONFIG_KEY); }
    catch { return { config: DEFAULT_SIGNAL_CONFIG, error: 'Could not read saved defaults. Using US, Momentum and social included for now. Check browser storage and reopen Settings to retry.' }; }
    if (raw === null) return { config: DEFAULT_SIGNAL_CONFIG, error: '' };
    try {
        const value: unknown = JSON.parse(raw);
        if (isSignalConfig(value)) return { config: { mode: value.mode, market: value.market, enableSocial: value.enableSocial }, error: '' };
    } catch { /* Preserve malformed bytes until an explicit Save. */ }
    return { config: DEFAULT_SIGNAL_CONFIG, error: 'Saved defaults could not be read. Using US, Momentum and social included for now. The original data stays untouched until you save defaults.' };
}

export function readNewsDefault(fallback: boolean): boolean {
    try {
        const saved = window.localStorage.getItem(NEWS_DEFAULT_KEY);
        if (saved === 'true' || saved === 'false') return saved === 'true';
    } catch { /* The shared defaults reader reports blocked storage. */ }
    return fallback;
}

export function writeSignalConfig(config: SignalConfig, news?: boolean): void {
    if (!isSignalConfig(config)) throw new Error('Choose a valid market, mode and social setting.');
    try {
        const previous = news === undefined ? null : window.localStorage.getItem(NEWS_DEFAULT_KEY);
        if (news !== undefined) window.localStorage.setItem(NEWS_DEFAULT_KEY, String(news));
        try {
            window.localStorage.setItem(SIGNAL_CONFIG_KEY, JSON.stringify({ mode: config.mode, market: config.market, enableSocial: config.enableSocial }));
        } catch (error) {
            if (news !== undefined) {
                if (previous === null) window.localStorage.removeItem(NEWS_DEFAULT_KEY);
                else window.localStorage.setItem(NEWS_DEFAULT_KEY, previous);
            }
            throw error;
        }
    } catch { throw new Error('Could not save defaults. Browser storage may be blocked or full. Your previous defaults were kept; try again.'); }
    window.dispatchEvent(new Event(SIGNAL_CONFIG_CHANGE_EVENT));
}

export function clearSignalConfig(): void {
    window.localStorage.removeItem(NEWS_DEFAULT_KEY);
    window.localStorage.removeItem(SIGNAL_CONFIG_KEY);
    window.dispatchEvent(new Event(SIGNAL_CONFIG_CHANGE_EVENT));
}
