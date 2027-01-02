import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { defaultDiscoveryFilterState, matchDiscoveryFilters, type DiscoveryFilterState } from '@/lib/research/discover-v9';
import { customScreenScore, describeRules, parseScreenRules, type ScreenRules } from '@/lib/research/discovery-screen';
import {
    compareSavedScreens, compareScreen, compareScreenRules, maxScreenVisits, nextVisits, readVisits, screenKey, screenRuns, screenVisit,
    screenConsistency, starterScreens, visitSequence, type Preset, type Visits,
} from '@/lib/research/discovery-screen-visits';
import type { QualityDiscoveryResult } from '@/lib/types/research-discovery';
import type { DiscoveryScan } from '@/components/shared/ResearchDiscover';
import { retrievedAt } from '@/components/shared/research-connected-data';
import { useV10 } from './v9-navigation';
import { DiscoveryScreenRules } from './DiscoveryScreenRules';
import type { ScanList } from './discover-scan-navigation';
import styles from '@/components/shared/research-discover.module.css';
import discover from './v9-discover.module.css';
import activeStyles from './discovery-active-filters.module.css';

const storageKey = 'signal-discover-filters-v1';
export { storageKey as savedFiltersKey, readPresets };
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
            for (const visit of visitSequence(visits)) {
                visit.screens = visit.screens.filter(screen => keys.has(screen.key));
            }
            localStorage.setItem(key, JSON.stringify(visits));
        }
    }
}

type ExitReason = NonNullable<ReturnType<typeof compareScreenRules>>['exitReasons'][number];

function ExitDisclosure({ reason, name }: { reason: ExitReason; name: string }) {
    const id = useId();
    const [open, setOpen] = useState(false);
    const { symbol, kind, text } = reason;
    const label = kind === 'unknown' ? 'What’s missing' : 'Why it left';
    const status = kind === 'unknown' ? 'Exit unconfirmed' : kind === 'ranking' ? 'Left the ranked list' : 'Stopped matching';
    return <span className={activeStyles.feedback} data-screen-exit={symbol}>
        <b>{symbol}</b> · {status}{' '}
        <button type="button" className={styles.filterChip} aria-label={`${label} for ${symbol} in ${name}`}
            aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{label}</button>
        <span id={id} hidden={!open}><br />{text}</span>
    </span>;
}

function MatchChanges({ result, comparable = true }: {
    result: NonNullable<ReturnType<typeof compareScreen>> & { exitReasons?: ExitReason[] }; comparable?: boolean;
}) {
    const unexplained = (symbol: string) => !result.exitReasons?.some(reason => reason.symbol === symbol);
    const ranking = result.ranking.filter(unexplained);
    const missing = result.missing.filter(unexplained);
    return <>
        {!!result.entered.length && <><br /><b>New matches</b> · {result.entered.join(', ')}</>}
        {!result.exitReasons && !!result.exited.length && <><br /><b>Stopped matching</b> · {result.exited.join(', ')}</>}
        {comparable && !result.entered.length && !result.exited.length && !result.exitReasons?.some(reason => reason.kind === 'ranking')
            && <><br />No confirmed match changes</>}
        {!!ranking.length && <><br />Ranked on one visit only · {ranking.join(', ')}</>}
        {!!missing.length && <><br />Missing observations · {missing.join(', ')}</>}
    </>;
}

function MatchConsistency({ runs, name }: { runs: ReturnType<typeof screenRuns>; name: string }) {
    const [symbol, setSymbol] = useState('');
    const [expanded, setExpanded] = useState(false);
    const id = useId();
    const stocks = screenConsistency(runs);
    const stock = stocks.find(item => item.symbol === symbol) ?? stocks[0];
    if (!stock) return null;
    const { matches, verified, unknown } = stock;
    return <span className={activeStyles.feedback} data-match-consistency="">
        <label className={activeStyles.baseline}>
            Match consistency
            <select aria-label={`Match consistency for ${name}`} value={stock.symbol} onChange={event => setSymbol(event.target.value)}>
                {stocks.map(item => <option key={item.symbol}>{item.symbol}</option>)}
            </select>
        </label>
        <span className={activeStyles.feedback} role="status">
            <b>{verified ? `${matches} ${matches === 1 ? 'match' : 'matches'} from ${verified} verified ${verified === 1 ? 'scan' : 'scans'}`
                : 'No verified scans'}</b> · {unknown} unknown
        </span>
        <button type="button" className={styles.link} aria-expanded={expanded} aria-controls={id}
            aria-label={`Scan details for ${stock.symbol} in ${name}`} onClick={() => setExpanded(!expanded)}>Scan details</button>
        <span id={id} hidden={!expanded}>
            {stock.scans.map(scan => <span key={scan.date} className={activeStyles.feedback}>
                {retrievedAt(scan.date)} · {scan.status === 'matches' ? 'Matched' : scan.status === 'outside-filters' ? 'Did not match'
                    : !scan.checked ? 'Unknown (incomplete check)' : !scan.ranked ? 'Unknown (unranked)' : 'Unknown (incomplete evidence)'}
            </span>)}
        </span>
    </span>;
}

function ScreenHistory({ history, item, savedSymbols, rows }: Pick<Controls, 'savedSymbols' | 'rows'> & { history: Visits; item: Preset }) {
    const [date, setDate] = useState('');
    const runs = screenRuns(history, item, savedSymbols);
    const [latest, ...earlier] = runs;
    if (!latest) return 'Checking visit history…';
    const prior = earlier.find(run => run.visit.date === date) ?? earlier[0];
    const result = prior && compareScreenRules({ current: latest.visit, previous: prior.visit }, item, savedSymbols, rows);
    const count = (n: number) => `${n} ${n === 1 ? 'match' : 'matches'}`;
    const comparable = prior && [...latest.known].filter(symbol => prior.known.has(symbol)).length;
    return <>
        <b>{count(latest.matches.length)}</b> · {retrievedAt(latest.visit.date)}
        {latest.visit.partial && ' · Partial scan coverage'}
        {latest.unverified > 0 && <> · {latest.unverified} unverified</>}
        {latest.matches.length > 0 && <><br />{latest.matches.join(', ')}</>}
        {prior && <MatchConsistency runs={runs} name={item.name} />}
        {!prior || !result ? <><br />No earlier visit with the same rules and scan scope.</> : <>
            {earlier.length > 1 && <label className={activeStyles.baseline}>
                Compare with
                <select aria-label={`Compare ${item.name} with an earlier scan`} value={prior.visit.date}
                    onChange={event => setDate(event.target.value)}>
                    {earlier.map(run => <option key={run.visit.date} value={run.visit.date}>
                        {retrievedAt(run.visit.date)} · {count(run.matches.length)}{run.visit.partial && ' · Partial'}
                    </option>)}
                </select>
            </label>}
            <span className={activeStyles.feedback} role="status">
                {count(prior.matches.length)} on {retrievedAt(prior.visit.date)}
                {prior.visit.partial && ' · Partial scan coverage'}
                {prior.unverified > 0 && <> · {prior.unverified} unverified</>}
                <br />{comparable === 0 ? 'No stocks comparable across both scans' :
                    `${comparable} ${comparable === 1 ? 'stock' : 'stocks'} checked and ranked with known results on both scans`}
                <MatchChanges result={result} comparable={comparable > 0} />
            </span>
            {result.exitReasons.map(reason => <ExitDisclosure key={prior.visit.date + reason.symbol} reason={reason} name={item.name} />)}
            <span role="status">
                {!!(result.cleared.length || result.changedInputs.length || result.newlyRanked.length || result.newCoverage.length || result.unknown.length) &&
                    <b className={activeStyles.feedback}>Why they match now</b>}
                {result.cleared.map(change => <span key={change.symbol} className={activeStyles.feedback} data-cleared-rule={change.symbol}>
                    <b>{change.symbol} cleared {change.label}</b>
                    <br />{change.before} → {change.after}
                </span>)}
                {!!result.changedInputs.length && <span className={activeStyles.feedback} data-match-driver="inputs">
                    <b>Filter inputs changed</b>
                    {item.rules ? <><br />No verified single-rule miss for {result.changedInputs.join(', ')}.</>
                        : <> · {result.changedInputs.join(', ')}</>}
                </span>}
                {!!result.newlyRanked.length && <span className={activeStyles.feedback} data-match-driver="ranked">
                    <b>Newly ranked</b> · {result.newlyRanked.join(', ')}
                    <br />Checked but unranked on the earlier scan.
                </span>}
                {!!result.newCoverage.length && <span className={activeStyles.feedback} data-match-driver="coverage">
                    <b>New coverage</b> · {result.newCoverage.join(', ')}
                    <br />The earlier scan lacked a required reading. A rule crossing is unconfirmed.
                </span>}
                {!!result.unknown.length && <span className={activeStyles.feedback} data-match-driver="unknown">
                    <b>Reason unknown</b> · {result.unknown.join(', ')}
                    <br />Too little evidence to compare inputs.
                </span>}
            </span>
        </>}
    </>;
}

function CompareSaved({ item, saved, history, savedSymbols, watchlistReady }: {
    item: Preset; saved: readonly Preset[]; history: Visits; savedSymbols: ReadonlySet<string>; watchlistReady: boolean;
}) {
    const [name, setName] = useState('');
    const other = saved.find(candidate => candidate.name === name && candidate !== item);
    const hideSaved = item.hideSaved || other?.hideSaved;
    const result = other && (!hideSaved || watchlistReady) && compareSavedScreens(history.current, item, other, savedSymbols);
    return <>
        <label className={activeStyles.baseline}>
            Compare {item.name} on this scan
            <select value={other?.name ?? ''} onChange={event => setName(event.target.value)}>
                <option value="">Choose another screen</option>
                {saved.filter(candidate => candidate !== item).map(candidate =>
                    <option key={candidate.name} value={candidate.name}>{candidate.name}</option>)}
            </select>
        </label>
        {other && <span className={activeStyles.feedback} role="status">
            {hideSaved && !watchlistReady ? 'A loaded watchlist is needed to compare these screens.'
                : !result ? 'Waiting for both screens on this scan.'
                : <>
                    {result.comparable} ranked {result.comparable === 1 ? 'stock' : 'stocks'} with verified results for both screens.
                    {hideSaved && ' Saved stocks excluded from both.'}
                    {result.comparable > 0 && <>
                        <br />Both · {result.both.join(', ') || 'None'}
                        <br />{item.name} only · {result.leftOnly.join(', ') || 'None'}
                        <br />{other.name} only · {result.rightOnly.join(', ') || 'None'}
                    </>}
                </>}
        </span>}
    </>;
}

function SavedFilters({ filters, setFilters, sectors, list, rows, scan, savedSymbols }: Controls) {
    const v10 = useV10();
    const id = useId();
    const [saved, setSaved] = useState<Saved | null>(null);
    const [name, setName] = useState('');
    const [message, setMessage] = useState('');
    const [history, setHistory] = useState<ReturnType<typeof nextVisits> | string>(null);
    const { data, enrichmentPending, earningsPending, retainedAt } = scan;
    useEffect(() => {
        if (!data || enrichmentPending) return;
        const key = visitKey(list);
        let active = true;
        const record = () => {
            if (!active) return null;
            const presets = readPresets();
            if (typeof presets === 'string' || !presets.length) return null;
            if (earningsPending && presets.some(item => item.rules?.earningsDays !== undefined)) {
                return 'Waiting for earnings dates before saving this scan.';
            }
            const current = screenVisit(data, rows, presets, retainedAt);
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
    }, [data, enrichmentPending, earningsPending, retainedAt, list, rows, saved]);

    function changes(item: Preset) {
        if (enrichmentPending) return 'Waiting for the completed scan.';
        if (earningsPending && item.rules?.earningsDays !== undefined) return 'Waiting for earnings dates before saving this scan.';
        if (item.hideSaved && scan.watchlistStatus === 'error') return 'Watchlist unavailable. Cannot compare this screen with “Hide saved stocks” on.';
        if (item.hideSaved && scan.watchlistStatus === 'loading') return 'Waiting for the watchlist to compare matches.';
        if (typeof history === 'string') return history;
        if (!history || history.current.date !== data?.generatedAt) return 'Checking visit history…';
        if (v10) return <ScreenHistory key={history.current.date + screenKey(item)}
            history={history} item={item} savedSymbols={savedSymbols} rows={rows} />;
        const result = compareScreen(history, item, savedSymbols);
        if (!result) return 'No earlier visit with the same rules and scan scope.';
        return <>
            Since {retrievedAt(result.date)}{result.partial && ' · Partial scan coverage'}
            <MatchChanges result={result} />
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
        if (v10) window.dispatchEvent(new Event(storageKey));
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
            {v10 && saved !== null && <section aria-label="Starter screens" className={activeStyles.starters}>
                <p>Choose a preset to replace custom rules. Sector and quick filters stay unchanged.</p>
                {starterScreens.map(({ name, rules }) => <button key={name} type="button" className={styles.filterChip}
                    onClick={() => {
                        setFilters({ ...filters, rules });
                        setMessage(`Applied ${name}.`);
                    }}>
                    <b>{name}</b>
                    <small>{describeRules(rules).join(' · ')}</small>
                </button>)}
            </section>}
            {saved === 'blocked' ? <p role="alert">Device storage is unavailable. You can still filter this scan.</p>
                : saved === 'invalid' ? <>
                    <p role="alert">Saved filters could not be read. Reset them to remove the damaged list on this device.</p>
                    <button type="button" className={styles.filterChip} onClick={() => write([], 'Saved filters reset.')}>Reset saved filters</button>
                </> : saved && <>
                    <p>Both lists share saved filters on this device. {v10
                        ? `Each keeps up to ${maxScreenVisits} distinct scans across all ranked groups. Updating a screen restarts its history.`
                        : 'Each compares its last two distinct scans. Updating a screen restarts its comparison.'}
                        {saved.some(item => item.hideSaved) && ' “Hide saved stocks” uses today’s watchlist for all scans.'}</p>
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
                                <small data-screen-changes="">{changes(item)}
                                    {v10 && applied && !unavailable && saved.length > 1 && history && typeof history !== 'string'
                                        && history.current.date === data?.generatedAt && !enrichmentPending && !earningsPending &&
                                        <CompareSaved item={item} saved={saved} history={history} savedSymbols={savedSymbols}
                                            watchlistReady={scan.watchlistStatus === 'ready'} />}
                                </small></span>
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

function activeFilters(filters: DiscoveryFilterState, mobile: boolean) {
    const chips: { label: string; next: DiscoveryFilterState }[] = [];
    if (mobile) {
        if (filters.sector !== 'all') chips.push({ label: filters.sector, next: { ...filters, sector: 'all' } });
        if (filters.lowRiskOnly) chips.push({ label: 'No risk warnings', next: { ...filters, lowRiskOnly: false } });
        if (filters.hideSaved) chips.push({ label: 'Hide saved stocks', next: { ...filters, hideSaved: false } });
    }
    // Remove the weight and its dependent threshold together. Phones split only the move bounds.
    const groups: Record<string, ScreenRules> = {};
    for (const [key, value] of Object.entries(filters.rules ?? {})) {
        const group = key === 'minCustomScore' ? 'trendWeight' : mobile ? key : key.replace(/^(min|max)(3m|6m)$/, '$2');
        groups[group] = { ...groups[group], [key]: value };
    }
    for (const group of Object.values(groups)) {
        const remaining = { ...filters.rules };
        for (const key of Object.keys(group)) delete remaining[key as keyof ScreenRules];
        const label = describeRules(group)[0];
        if (label) chips.push({ label, next: { ...filters, rules: Object.keys(remaining).length ? remaining : undefined } });
    }
    return chips;
}

export function DiscoveryScanFilters({ label, children, mobileCount, coverage, previewGroup, ...controls }: Controls & {
    label: string; children: ReactNode; mobileCount?: number; coverage: ReactNode;
    previewGroup?: { name: string; rows: readonly QualityDiscoveryResult[] };
}) {
    const { filters, setFilters, sectors, rows, scan, savedSymbols } = controls;
    const opener = useRef<HTMLButtonElement>(null);
    const v10 = useV10();
    const mobile = mobileCount !== undefined;
    const chips = mobile || v10 ? activeFilters(filters, mobile) : [];
    const resetInRow = v10 && chips.length > 0;
    const reset = (filters.sector !== 'all' || filters.lowRiskOnly || filters.hideSaved || filters.rules) &&
        <button type="button" className={styles.link} onClick={() => {
            setFilters(defaultDiscoveryFilterState);
            if (v10) opener.current?.focus();
        }}>{v10 ? 'Reset all filters' : 'Reset'}</button>;
    const unknown = filters.rules && rows.filter(row =>
        matchDiscoveryFilters(row, filters, savedSymbols, scan.data?.generatedAt) === 'unknown').length;
    const weight = filters.rules?.trendWeight;
    const scores = weight === undefined ? [] : rows
        .filter(row => matchDiscoveryFilters(row, filters, savedSymbols, scan.data?.generatedAt) === 'matches')
        .map(row => `${row.symbol} ${customScreenScore(row, weight)}`);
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
            preview={previewGroup && { ...previewGroup, scan, savedSymbols }}
            mobileCount={mobile ? chips.length - Number(filters.sector !== 'all') : undefined} />
        {v10 && children}
        {/* Keep the dialog in place on rotation. Moving an open native dialog drops its modal state. */}
        <SavedFilters {...controls} />
        {chips.length > 0 && <div className={v10 ? activeStyles.row : discover.activeFilters}
            role={v10 ? 'group' : undefined} aria-label={v10 ? 'Active filters' : undefined}>
            {chips.map(({ label, next }) => <button key={label} type="button" className={styles.filterChip}
                aria-label={`Remove ${label}`} onClick={() => { setFilters(next); opener.current?.focus(); }}>
                {label} <span aria-hidden="true">×</span>
            </button>)}
            {resetInRow && reset}
        </div>}
        {!resetInRow && reset}
        {scores.length > 0 && <small className={discover.filterHint} role="status">
            <b>Custom scores across ranked groups</b> · {scores.join(' · ')}
        </small>}
        {filters.rules && (!mobile || !!unknown) && <small className={v10 && !unknown ? styles.srOnly : discover.filterHint} role="status">
            {!mobile && <span className={v10 ? styles.srOnly : undefined}>{describeRules(filters.rules).join(' · ')}{!!unknown && ' · '}</span>}
            {!!unknown && <>{unknown} ranked {unknown === 1 ? 'stock lacks' : 'stocks lack'} required evidence</>}</small>}
        {filters.lowRiskOnly && <small className={discover.filterHint}>Includes partial checks when no warning added risk points.</small>}
        {filters.hideSaved && scan.watchlistStatus !== 'ready' && <small className={discover.filterHint}>
            {scan.watchlistStatus === 'error' ? 'Watchlist unavailable.' : 'Loading watchlist…'} Saved stocks may still appear.</small>}
        {mobile && coverage}
        {(mobile || !v10) && <div className={discover.listHeading}>
            {mobile && <h3>{mobileCount} {mobileCount === 1 ? 'stock' : 'stocks'} shown</h3>}
            {!v10 && children}
        </div>}
    </div>;
}
