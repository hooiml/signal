import { useId, useRef, useState } from 'react';
import type { DiscoveryFilterState } from '@/lib/research/discover-v9';
import { coverageLabels, describeRules, parseScreenRules, ranges, stageLabels, valuationLabels } from '@/lib/research/discovery-screen';
import styles from '@/components/shared/research-discover.module.css';
import discover from './v9-discover.module.css';

export function DiscoveryScreenRules({ filters, setFilters }: {
    filters: DiscoveryFilterState;
    setFilters: (filters: DiscoveryFilterState) => void;
}) {
    const [open, setOpen] = useState(false);
    const [error, setError] = useState('');
    const id = useId();
    const opener = useRef<HTMLButtonElement>(null);
    const { rules } = filters;
    const labels = describeRules(rules);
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
            onClick={() => open ? close() : setOpen(true)}>More filters{labels.length > 0 && ` (${labels.length})`}</button>
        {open && <form key={JSON.stringify(rules)} id={id} className={discover.rules} aria-label="Screen criteria"
            onInput={() => { if (error) setError(''); }}
            onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}
            onSubmit={event => {
                event.preventDefault();
                const raw: Record<string, number | string> = {};
                for (const [key, value] of new FormData(event.currentTarget)) {
                    if (typeof value === 'string' && value) raw[key] = Object.hasOwn(ranges, key) ? Number(value) : value;
                }
                const next = parseScreenRules(raw);
                if (!next) return setError('Each minimum price change must be at or below its maximum.');
                setFilters({ ...filters, rules: Object.keys(next).length ? next : undefined });
                close();
            }}>
            {number('minScore')}{number('minQuality')}
            {choice('stage', 'Trend stage', stageLabels)}{choice('coverage', 'Evidence coverage', coverageLabels)}
            {choice('valuation', 'Valuation screen', valuationLabels)}{number('earningsDays')}
            {number('min3m')}{number('max3m')}{number('min6m')}{number('max6m')}
            <p>Full checks require five trading checks and seven financial inputs with comparable cash and debt.
                The earnings filter checks up to 20 days from the UTC scan day. Results show estimates through day 90. Missing inputs cannot satisfy a rule.</p>
            {error && <p role="alert">{error}</p>}
            <div>
                <button type="submit" className={styles.filterChip}>Apply filters</button>
                <button type="button" className={styles.link} onClick={close}>Cancel</button>
            </div>
        </form>}
    </>;
}
