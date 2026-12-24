import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { defaultDiscoveryFilterState, matchDiscoveryFilters, type DiscoveryFilterState } from '@/lib/research/discover-v9';
import { describeRules, parseScreenRules } from '@/lib/research/discovery-screen';
import { compareScreen, nextVisits, readVisits, screenKey, screenVisit, type Preset } from '@/lib/research/discovery-screen-visits';
import type { QualityDiscoveryResult } from '@/lib/types/research-discovery';
import type { DiscoveryScan } from '@/components/shared/ResearchDiscover';
import { retrievedAt } from '@/components/shared/research-connected-data';
import { useV10 } from './v9-navigation';
import { DiscoveryScreenRules } from './DiscoveryScreenRules';
import type { ScanList } from './discover-scan-navigation';
import styles from '@/components/shared/research-discover.module.css';
import discover from './v9-discover.module.css';

const storageKey = 'signal-discover-filters-v1';
const maxSets = 12;
const maxName = 40;
type Saved = readonly Preset[] | 'invalid' | 'blocked';

function readPresets(): Saved {
    let raw;
    try {
        raw = localStorage.getItem(storageKey);
    } catch {
        return 'blocked';
    }
    if (raw === null) return [];
    try {
        if (raw.length > 24000) return 'invalid';
        const values: unknown = JSON.parse(raw);
        if (!Array.isArray(values) || values.length > maxSets) return 'invalid';
        const names = new Set<string>();
        const sets: Preset[] = [];
        for (const value of values) {
            if (!value || typeof value !== 'object') return 'invalid';
            const { name, sector, hideSaved, lowRiskOnly } = value;
            if (typeof name !== 'string' || !name || name !== name.trim() || name.length > maxName || names.has(name.toLowerCase())
                || typeof sector !== 'string' || !sector || sector !== sector.trim() || sector.length > 80
                || typeof hideSaved !== 'boolean' || typeof lowRiskOnly !== 'boolean') return 'invalid';
            names.add(name.toLowerCase());
            const rules = value.rules === undefined ? undefined : parseScreenRules(value.rules);
            if (rules === null) return 'invalid';
            sets.push({ name, sector, hideSaved, lowRiskOnly, ...(rules && Object.keys(rules).length && { rules }) });
        }
        return sets;
    } catch {
        return 'invalid';
    }
}

type Controls = {
    filters: DiscoveryFilterState;
    setFilters: (next: DiscoveryFilterState) => void;
    sectors: readonly string[];
    list: ScanList;
    rows: readonly QualityDiscoveryResult[];
    scan: DiscoveryScan;
    savedSymbols: ReadonlySet<string>;
};

const visitKey = (list: ScanList) => `signal-discover-visits-v1-${list}`;

function pruneVisits(presets: readonly Preset[]) {
    const keys = new Set(presets.map(screenKey));
    for (const list of ['trending', 'early'] as const) {
        const key = visitKey(list);
        const visits = readVisits(localStorage.getItem(key));
        if (!visits) continue;
        if (!keys.size) localStorage.removeItem(key);
        else {
            for (const visit of [visits.current, visits.previous]) {
                if (visit) visit.screens = visit.screens.filter(screen => keys.has(screen.key));
            }
            localStorage.setItem(key, JSON.stringify(visits));
        }
    }
}

function SavedFilters({ filters, setFilters, sectors, list, rows, scan, savedSymbols }: Controls) {
    const v10 = useV10();
    const id = useId();
    const [saved, setSaved] = useState<Saved | null>(null);
    const [name, setName] = useState('');
    const [message, setMessage] = useState('');
    const [history, setHistory] = useState<ReturnType<typeof nextVisits> | string>(null);
    const { data, enrichmentPending } = scan;
    useEffect(() => {
        if (!data || enrichmentPending) return;
        const key = visitKey(list);
        let active = true;
        const record = () => {
            if (!active) return null;
            const presets = readPresets();
            if (typeof presets === 'string' || !presets.length) return null;
            const current = screenVisit(data, rows, presets);
            if (!current) return 'Scan coverage or ranking version unavailable. No comparison saved.';
            const raw = localStorage.getItem(key);
            const visits = nextVisits(readVisits(raw), current);
            if (!visits) return 'A newer visit is already saved on this device.';
            const next = JSON.stringify(visits);
            if (raw !== next) localStorage.setItem(key, next);
            return visits;
        };
        // Serialize competing scan refreshes in tabs where Web Locks are available.
        const update = navigator.locks ? navigator.locks.request(key, record) : Promise.resolve().then(record);
        void update.then(result => { if (active) setHistory(result); })
            .catch(() => { if (active) setHistory('Visit history is unavailable on this device.'); });
        return () => { active = false; };
    }, [data, enrichmentPending, list, rows, saved]);

    function changes(item: Preset) {
        if (enrichmentPending) return 'Waiting for the completed scan.';
        if (item.hideSaved && scan.watchlistStatus === 'error') return 'Watchlist unavailable. Cannot compare this screen with “Hide saved stocks” on.';
        if (item.hideSaved && scan.watchlistStatus === 'loading') return 'Waiting for the watchlist to compare matches.';
        if (typeof history === 'string') return history;
        if (!history || history.current.date !== data?.generatedAt) return 'Checking visit history…';
        const result = compareScreen(history, item, savedSymbols);
        if (!result) return 'No earlier visit with the same rules and scan scope.';
        return <>
            Since {retrievedAt(result.date)}{result.partial && ' · Partial scan coverage'}
            {!!result.entered.length && <><br /><b>New matches</b> · {result.entered.join(', ')}</>}
            {!!result.exited.length && <><br /><b>Stopped matching</b> · {result.exited.join(', ')}</>}
            {!result.entered.length && !result.exited.length && <><br />No confirmed match changes</>}
            {!!result.ranking.length && <><br />Ranked on one visit only · {result.ranking.join(', ')}</>}
            {!!result.missing.length && <><br />Missing observations · {result.missing.join(', ')}</>}
        </>;
    }

    function write(next: readonly Preset[], success: string) {
        // Do not overwrite changes made in another tab while the panel was open.
        const latest = readPresets();
        const fingerprint = (value: Saved | null) => !value || typeof value === 'string' ? value : JSON.stringify(value.map(screenKey));
        if (latest === 'blocked' || fingerprint(latest) !== fingerprint(saved)) {
            setSaved(latest);
            setMessage('Saved filters changed or could not be read. Check the list and try again.');
            return;
        }
        try {
            if (next.length) localStorage.setItem(storageKey, JSON.stringify(next));
            else localStorage.removeItem(storageKey);
        } catch {
            setMessage('Could not update saved filters on this device. Try again.');
            return;
        }
        setSaved(next);
        try {
            pruneVisits(next);
            setMessage(success);
        } catch {
            setMessage(`${success} Could not clear old comparisons on this device.`);
        }
        setName('');
    }

    return <>
        <button type="button" className={styles.filterChip} aria-expanded={saved !== null} aria-controls={id}
            onClick={() => { setSaved(saved === null ? readPresets() : null); setMessage(''); }}>{v10 ? <>Saved<span className={discover.filterSuffix}> filters</span></> : 'Saved filters'}</button>
        <div className={discover.presets} id={id} hidden={saved === null}>
            {saved === 'blocked' ? <p role="alert">Device storage is unavailable. You can still filter this scan.</p>
                : saved === 'invalid' ? <>
                    <p role="alert">Saved filters could not be read. Reset them to remove the damaged list on this device.</p>
                    <button type="button" className={styles.filterChip} onClick={() => write([], 'Saved filters reset.')}>Reset saved filters</button>
                </> : saved && <>
                    <p>Both lists share saved filters on this device. Each compares its last two distinct scans.
                        Updating a screen restarts its comparison.{saved.some(item => item.hideSaved) && ' “Hide saved stocks” uses today’s watchlist for both scans.'}</p>
                    <form onSubmit={event => {
                        event.preventDefault();
                        const trimmed = name.trim();
                        if (!trimmed) return setMessage('Enter a name for these filters.');
                        if (saved.some(item => item.name.toLowerCase() === trimmed.toLowerCase())) return setMessage('That name is already in use. Choose another name.');
                        if (saved.length >= maxSets) return setMessage(`Delete a set before saving more than ${maxSets}.`);
                        write([...saved, { name: trimmed, ...filters }], `Saved ${trimmed}.`);
                    }}>
                        <label htmlFor={`${id}-name`}>Filter name</label>
                        <input id={`${id}-name`} maxLength={maxName}
                            value={name} onChange={event => setName(event.target.value)} />
                        <button type="submit" className={styles.filterChip}>Save filters</button>
                    </form>
                    {saved.map(item => {
                        const { name, ...selection } = item;
                        const unavailable = item.sector !== 'all' && !sectors.includes(item.sector);
                        const applied = screenKey(item) === screenKey({ name, ...filters });
                        return <div key={name}>
                            <span><b>{name}</b>{applied && !unavailable ? ' · Applied' : <><br />{[item.sector === 'all' ? 'All sectors' : item.sector,
                                item.lowRiskOnly && 'No risk warnings', item.hideSaved && 'Hide saved stocks', ...describeRules(item.rules),
                                unavailable && 'Sector unavailable in this scan'].filter(Boolean).join(' · ')}</>}
                                <small data-screen-changes="">{changes(item)}</small></span>
                            <button type="button" className={styles.filterChip} aria-label={`Apply ${name}`} disabled={unavailable}
                                onClick={() => { setFilters(selection); setMessage(`Applied ${name}.`); }}>Apply</button>
                            {!applied && <button type="button" className={styles.link}
                                aria-label={`Update ${name} with applied filters`}
                                onClick={() => write(saved.map(other => other === item ? { name, ...filters } : other), `Updated ${name}. Comparison restarted.`)}>Update</button>}
                            <button type="button" className={styles.link} aria-label={`Delete ${name}`}
                                onClick={() => write(saved.filter(other => other !== item), `Deleted ${name}.`)}>Delete</button>
                        </div>;
                    })}
                </>}
            <p role="status">{message}</p>
        </div>
    </>;
}

function activeFilters(filters: DiscoveryFilterState) {
    const chips: { label: string; next: DiscoveryFilterState }[] = [];
    if (filters.sector !== 'all') chips.push({ label: filters.sector, next: { ...filters, sector: 'all' } });
    if (filters.lowRiskOnly) chips.push({ label: 'No risk warnings', next: { ...filters, lowRiskOnly: false } });
    if (filters.hideSaved) chips.push({ label: 'Hide saved stocks', next: { ...filters, hideSaved: false } });
    for (const [key, value] of Object.entries(filters.rules ?? {})) {
        const remaining = { ...filters.rules };
        delete remaining[key as keyof typeof remaining];
        const label = describeRules({ [key]: value })[0];
        if (label) chips.push({ label, next: { ...filters, rules: Object.keys(remaining).length ? remaining : undefined } });
    }
    return chips;
}

export function DiscoveryScanFilters({ label, children, mobileCount, coverage, ...controls }: Controls & {
    label: string; children: ReactNode; mobileCount?: number; coverage: ReactNode;
}) {
    const { filters, setFilters, sectors, rows, scan, savedSymbols } = controls;
    const opener = useRef<HTMLButtonElement>(null);
    const mobile = mobileCount !== undefined;
    const chips = mobile ? activeFilters(filters) : [];
    const unknown = filters.rules && rows.filter(row =>
        matchDiscoveryFilters(row, filters, savedSymbols, scan.data?.generatedAt) === 'unknown').length;
    return <div className={styles.filterBar} data-testid="discover-filter-bar" role="group" aria-label={label}>
        <label className={styles.filterSelectWrap}>
            <span className={styles.srOnly}>Sector</span>
            <select aria-label="Filter by sector" value={filters.sector} onChange={event => setFilters({ ...filters, sector: event.target.value })}>
                <option value="all">All sectors</option>
                {sectors.map(sector => <option key={sector} value={sector}>{sector}</option>)}
            </select>
        </label>
        {!mobile && <>
            <button type="button" className={styles.filterChip} aria-pressed={filters.lowRiskOnly}
                onClick={() => setFilters({ ...filters, lowRiskOnly: !filters.lowRiskOnly })}>No risk warnings</button>
            <button type="button" className={styles.filterChip} aria-pressed={filters.hideSaved}
                onClick={() => setFilters({ ...filters, hideSaved: !filters.hideSaved })}>Hide saved stocks</button>
        </>}
        <DiscoveryScreenRules filters={filters} setFilters={setFilters} opener={opener}
            mobileCount={mobile ? chips.length - Number(filters.sector !== 'all') : undefined} />
        {/* Keep the dialog in place on rotation. Moving an open native dialog drops its modal state. */}
        <SavedFilters {...controls} />
        {chips.length > 0 && <div className={discover.activeFilters}>
            {chips.map(({ label, next }) => <button key={label} type="button" className={styles.filterChip}
                aria-label={`Remove ${label}`} onClick={() => { setFilters(next); opener.current?.focus(); }}>
                {label} <span aria-hidden="true">×</span>
            </button>)}
        </div>}
        {(filters.sector !== 'all' || filters.lowRiskOnly || filters.hideSaved || filters.rules) &&
            <button type="button" className={styles.link} onClick={() => setFilters(defaultDiscoveryFilterState)}>Reset</button>}
        {filters.rules && (!mobile || !!unknown) && <small className={discover.filterHint} role="status">{!mobile && describeRules(filters.rules).join(' · ')}
            {!!unknown && <>{!mobile && ' · '}{unknown} ranked {unknown === 1 ? 'stock lacks' : 'stocks lack'} required evidence</>}</small>}
        {filters.lowRiskOnly && <small className={discover.filterHint}>Includes partial checks when no warning added risk points.</small>}
        {filters.hideSaved && scan.watchlistStatus !== 'ready' && <small className={discover.filterHint}>
            {scan.watchlistStatus === 'error' ? 'Watchlist unavailable.' : 'Loading watchlist…'} Saved stocks may still appear.</small>}
        {mobile && coverage}
        <div className={discover.listHeading}>
            {mobile && <h3>{mobileCount} {mobileCount === 1 ? 'stock' : 'stocks'} shown</h3>}
            {children}
        </div>
    </div>;
}
