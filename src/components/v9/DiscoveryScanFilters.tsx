import { useId, useState, type ReactNode } from 'react';
import { defaultDiscoveryFilterState, type DiscoveryFilterState } from '@/lib/research/discover-v9';
import styles from '@/components/v8/research-discover-v8.module.css';
import discover from './v9-discover.module.css';

const storageKey = 'signal-discover-filters-v1';
const maxSets = 12;
const maxName = 40;
type Preset = DiscoveryFilterState & { name: string };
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
            sets.push({ name, sector, hideSaved, lowRiskOnly });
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
};

function SavedFilters({ filters, setFilters, sectors }: Controls) {
    const id = useId();
    const [saved, setSaved] = useState<Saved | null>(null);
    const [name, setName] = useState('');
    const [message, setMessage] = useState('');

    function write(next: readonly Preset[], success: string) {
        // Do not overwrite changes made in another tab while the panel was open.
        const latest = readPresets();
        if (latest === 'blocked' || JSON.stringify(latest) !== JSON.stringify(saved)) {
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
        setMessage(success);
        setName('');
    }

    return <>
        <button type="button" className={styles.filterChip} aria-expanded={saved !== null} aria-controls={id}
            onClick={() => { setSaved(saved === null ? readPresets() : null); setMessage(''); }}>Saved filters</button>
        <div className={discover.presets} id={id} hidden={saved === null}>
            {saved === 'blocked' ? <p role="alert">Device storage is unavailable. You can still filter this scan.</p>
                : saved === 'invalid' ? <>
                    <p role="alert">Saved filters could not be read. Reset them to remove the damaged list on this device.</p>
                    <button type="button" className={styles.filterChip} onClick={() => write([], 'Saved filters reset.')}>Reset saved filters</button>
                </> : saved && <>
                    <p>Save the current filters on this device for Trending and Early trends.</p>
                    <form onSubmit={event => {
                        event.preventDefault();
                        const trimmed = name.trim();
                        if (!trimmed) return setMessage('Enter a filter set name.');
                        if (saved.some(item => item.name.toLowerCase() === trimmed.toLowerCase())) return setMessage('That name is already in use. Choose another name.');
                        if (saved.length >= maxSets) return setMessage(`Delete a set before saving more than ${maxSets}.`);
                        const { sector, hideSaved, lowRiskOnly } = filters;
                        write([...saved, { name: trimmed, sector, hideSaved, lowRiskOnly }], `Saved ${trimmed}.`);
                    }}>
                        <input aria-label="Filter set name" placeholder="Filter set name" maxLength={maxName}
                            value={name} onChange={event => setName(event.target.value)} />
                        <button type="submit" className={styles.filterChip}>Save filters</button>
                    </form>
                    {saved.map(item => {
                        const { name, ...selection } = item;
                        const unavailable = item.sector !== 'all' && !sectors.includes(item.sector);
                        return <div key={name}>
                            <span><b>{name}</b><br />{[item.sector === 'all' ? 'All sectors' : item.sector,
                                item.lowRiskOnly && '0 scored warnings', item.hideSaved && 'Hide saved',
                                unavailable && 'Sector unavailable in this scan'].filter(Boolean).join(' · ')}</span>
                            <button type="button" className={styles.filterChip} aria-label={`Apply ${name}`} disabled={unavailable}
                                onClick={() => { setFilters(selection); setMessage(`Applied ${name}.`); }}>Apply</button>
                            <button type="button" className={styles.link} aria-label={`Delete ${name}`}
                                onClick={() => write(saved.filter(other => other !== item), `Deleted ${name}.`)}>Delete</button>
                        </div>;
                    })}
                </>}
            <p role="status">{message}</p>
        </div>
    </>;
}

export function DiscoveryScanFilters({ filters, setFilters, sectors, label, children }: Controls & { label: string; children: ReactNode }) {
    return <div className={styles.filterBar} data-testid="discover-filter-bar" role="group" aria-label={label}>
        <label className={styles.filterSelectWrap}>
            <span className={styles.srOnly}>Sector</span>
            <select aria-label="Filter by sector" value={filters.sector} onChange={event => setFilters({ ...filters, sector: event.target.value })}>
                <option value="all">All sectors</option>
                {sectors.map(sector => <option key={sector} value={sector}>{sector}</option>)}
            </select>
        </label>
        <button type="button" className={styles.filterChip} aria-pressed={filters.lowRiskOnly}
            onClick={() => setFilters({ ...filters, lowRiskOnly: !filters.lowRiskOnly })}>0 scored warnings</button>
        <button type="button" className={styles.filterChip} aria-pressed={filters.hideSaved}
            onClick={() => setFilters({ ...filters, hideSaved: !filters.hideSaved })}>Hide saved</button>
        {(filters.sector !== 'all' || filters.lowRiskOnly || filters.hideSaved) &&
            <button type="button" className={styles.link} onClick={() => setFilters(defaultDiscoveryFilterState)}>Reset</button>}
        {children}
        <SavedFilters filters={filters} setFilters={setFilters} sectors={sectors} />
        {filters.lowRiskOnly && <small className={discover.filterHint}>Includes stocks with missing data when the scan scored no warnings.</small>}
    </div>;
}
