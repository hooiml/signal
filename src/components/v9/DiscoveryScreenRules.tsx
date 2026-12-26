import { useId, useState, type RefObject } from 'react';
import type { DiscoveryFilterState } from '@/lib/research/discover-v9';
import { coverageLabels, describeRules, parseScreenRules, ranges, stageLabels, valuationLabels } from '@/lib/research/discovery-screen';
import { useV10 } from './v9-navigation';
import styles from '@/components/shared/research-discover.module.css';
import discover from './v9-discover.module.css';
import activeStyles from './discovery-active-filters.module.css';

function TrendWeight({ initial }: { initial?: number }) {
    const [weight, setWeight] = useState(initial);
    const [label, min, max] = ranges.trendWeight;
    return <label>
        {label}
        <small aria-live="polite">{weight !== undefined && Number.isInteger(weight) && weight >= min && weight <= max
            ? `Quality weight ${100 - weight}%` : 'Quality gets the rest'}</small>
        <input type="number" name="trendWeight" min={min} max={max} step={1} placeholder="Off"
            defaultValue={initial} onChange={event => setWeight(event.target.valueAsNumber)} />
    </label>;
}

export function DiscoveryScreenRules({ filters, setFilters, opener, mobileCount }: {
    filters: DiscoveryFilterState;
    setFilters: (filters: DiscoveryFilterState) => void;
    opener: RefObject<HTMLButtonElement | null>;
    mobileCount?: number;
}) {
    const [open, setOpen] = useState(false);
    const [error, setError] = useState('');
    const id = useId();
    const mobile = mobileCount !== undefined;
    const v10 = useV10();
    const { rules } = filters;
    const advanced = rules?.trendWeight !== undefined || rules?.minRevenueGrowth !== undefined || rules?.minGrossMargin !== undefined
        || rules?.minOperatingMargin !== undefined || rules?.maxShareChange !== undefined;
    const count = mobileCount ?? describeRules(rules).length;
    function close() {
        setOpen(false);
        setError('');
        opener.current?.focus();
    }
    function choice(name: 'stage' | 'valuation' | 'coverage', title: string, options: Record<string, string>) {
        return <label>{title}
            <select name={name} defaultValue={rules?.[name] ?? ''}>
                <option value="">Any</option>
                {Object.entries(options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
        </label>;
    }
    function number(name: keyof typeof ranges) {
        const [label, min, max] = ranges[name];
        return <label>{label}
            <input type="number" name={name} step={min === 0 ? 1 : 'any'} min={min} max={max}
                placeholder={min === 0 ? `0–${max}` : 'Any'} defaultValue={rules?.[name]} />
        </label>;
    }
    return <>
        <button ref={opener} type="button" className={styles.filterChip} aria-expanded={open} aria-controls={id}
            onClick={() => open ? close() : setOpen(true)}>{mobile ? 'Filters' : 'More filters'}{count > 0 && ` (${count})`}</button>
        {open && <form key={JSON.stringify(rules)} id={id} className={discover.rules} aria-label="Screen criteria"
            onInput={() => { if (error) setError(''); }}
            onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}
            onSubmit={event => {
                event.preventDefault();
                const raw: Record<string, number | string> = {};
                const fields = new FormData(event.currentTarget);
                // These inputs stay mounted across rotation, including pending phone edits.
                const toggles = { lowRiskOnly: fields.has('lowRiskOnly'), hideSaved: fields.has('hideSaved') };
                fields.delete('lowRiskOnly');
                fields.delete('hideSaved');
                for (const [key, value] of fields) {
                    if (typeof value === 'string' && value) raw[key] = Object.hasOwn(ranges, key) ? Number(value) : value;
                }
                if (raw.minCustomScore !== undefined && raw.trendWeight === undefined) {
                    return setError('Enter a trend weight from 0 to 100 to use a minimum custom score.');
                }
                const next = parseScreenRules(raw);
                if (!next) return setError('Each minimum price change must be at or below its maximum.');
                setFilters({ ...filters, ...toggles, rules: Object.keys(next).length ? next : undefined });
                close();
            }}>
            <div className={discover.quickFilters} hidden={!mobile}>
                <label><input key={String(filters.lowRiskOnly)} name="lowRiskOnly" type="checkbox" defaultChecked={filters.lowRiskOnly} />No risk warnings</label>
                <label><input key={String(filters.hideSaved)} name="hideSaved" type="checkbox" defaultChecked={filters.hideSaved} />Hide saved stocks</label>
            </div>
            {number('minScore')}{number('minQuality')}
            {choice('stage', 'Trend stage', stageLabels)}{choice('coverage', 'Trading checks & financial data', coverageLabels)}
            {choice('valuation', 'Valuation screen', valuationLabels)}{number('earningsDays')}
            {number('min3m')}{number('max3m')}{number('min6m')}{number('max6m')}
            <p>Complete coverage requires all five trading checks and seven financial inputs with comparable cash and debt.
                The earnings filter checks up to 20 days from the UTC scan day. Results show estimates through day 90. Missing inputs cannot satisfy a rule.</p>
            {(v10 || advanced) && <details className={activeStyles.advanced} open={advanced}>
                <summary>Fundamentals and custom weights</summary>
                <section className={discover.rules}>
                    {number('minRevenueGrowth')}{number('minGrossMargin')}{number('minOperatingMargin')}{number('maxShareChange')}
                    <p>These percentages use the SEC figures in this scan. Enter a trend weight to calculate a separate score.
                        Each weighted component needs a score. Stock ranks and the original minimum score stay unchanged.</p>
                    <TrendWeight initial={rules?.trendWeight} />
                    {number('minCustomScore')}
                </section>
            </details>}
            {error && <p role="alert">{error}</p>}
            <div>
                <button type="submit" className={styles.filterChip}>Apply filters</button>
                <button type="button" className={styles.link} onClick={close}>Cancel</button>
            </div>
        </form>}
    </>;
}
