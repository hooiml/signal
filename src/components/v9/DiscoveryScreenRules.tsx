import { useId, useState, type RefObject } from 'react';
import type { DiscoveryFilterState } from '@/lib/research/discover-v9';
import type { DiscoveryScan } from '@/components/shared/ResearchDiscover';
import type { QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { previewRuleChange } from '@/lib/research/discovery-rule-preview';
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

type Preview = {
    name: string;
    rows: readonly QualityDiscoveryResult[];
    scan: DiscoveryScan;
    savedSymbols: ReadonlySet<string>;
};

function readCriteria(form: HTMLFormElement, filters: DiscoveryFilterState) {
    if (form.matches(':invalid')) return 'Check the allowed ranges before previewing.';
    const raw: Record<string, number | string> = {};
    const fields = new FormData(form);
    // Keep pending phone edits through rotation, but let unchanged toggles follow the desktop controls.
    const toggles: { lowRiskOnly?: boolean; hideSaved?: boolean } = {};
    for (const key of ['lowRiskOnly', 'hideSaved'] as const) {
        if (fields.has(key) !== filters[key]) toggles[key] = fields.has(key);
        fields.delete(key);
    }
    for (const [key, value] of fields) {
        if (typeof value === 'string' && value) raw[key] = Object.hasOwn(ranges, key) ? Number(value) : value;
    }
    if (raw.minCustomScore !== undefined && raw.trendWeight === undefined) {
        return 'Enter a trend weight from 0 to 100 to use a minimum custom score.';
    }
    const rules = parseScreenRules(raw);
    if (!rules) return 'Each minimum price change must be at or below its maximum.';
    return { ...toggles, rules: Object.keys(rules).length ? rules : undefined };
}

function rulePreview({ name, rows, scan, savedSymbols }: Preview, filters: DiscoveryFilterState, draft?: ReturnType<typeof readCriteria>) {
    if (typeof draft === 'string') return draft;
    const hint = 'Change one or two numeric fields to preview which stocks enter or leave. Keep other filters unchanged.';
    if (!draft) return hint;
    if (!scan.data || scan.enrichmentPending) return 'Waiting for the completed scan.';
    if (filters.hideSaved && scan.watchlistStatus !== 'ready') return 'A loaded watchlist is needed to exclude saved stocks.';
    const earnings = filters.rules?.earningsDays !== undefined || draft.rules?.earningsDays !== undefined;
    if (earnings && scan.earningsPending) return 'Waiting for earnings dates.';
    const change = previewRuleChange(filters, { ...filters, ...draft }, rows, savedSymbols, scan.data.generatedAt, scan.retainedAt);
    if (!change) return hint;
    if (!rows.length) return `No stocks loaded in ${name}.`;
    const { entered, exited, unknown } = change;
    const missing = !!unknown.length && <span>Missing readings{earnings && ' or retained earnings dates'} can’t confirm a change.</span>;
    if ('pair' in change) {
        const { first, second, both, either, unclear } = change.pair;
        const net = entered.length - exited.length;
        return <>
            <strong>Preview in {name} · {rows.length} loaded</strong>
            <span>Enter ({entered.length}) · Leave ({exited.length}) · Unknown ({unknown.length})</span>
            {unknown.length === rows.length ? <span>No verified comparisons.</span>
                : <span>Verified net change {net > 0 && '+'}{net}</span>}
            {missing}
            <details className={activeStyles.advanced}>
                <summary>Which edits mattered?</summary>
                {[first, second].map(({ key, before, after, entered }) => <p key={key}>
                    <b>{ranges[key][0]} · {before ?? 'Off'} → {after ?? 'Off'}</b>
                    <br />This edit alone ({entered.length}) {entered.join(', ') || 'None'}
                </p>)}
                <p><b>Needs both edits ({both.length})</b> {both.join(', ') || 'None'}</p>
                {!!either.length && <p><b>Either edit works ({either.length})</b> {either.join(', ')}</p>}
                {!!unclear.length && <p><b>Enter ({unclear.length}) with unclear cause</b> {unclear.join(', ')}.
                    An edit on its own is invalid or lacks evidence.</p>}
                <p><b>Leave ({exited.length})</b> {exited.join(', ') || 'None'}</p>
                <p><b>Unknown ({unknown.length})</b> {unknown.join(', ') || 'None'}</p>
            </details>
        </>;
    }
    const { key, before, after } = change;
    return <>
        <strong>{ranges[key][0]} · {before ?? 'Off'} → {after ?? 'Off'}</strong>
        <span>Preview in {name} · {rows.length} loaded</span>
        <span><b>Enter ({entered.length})</b> {entered.join(', ') || 'None'}</span>
        <span><b>Leave ({exited.length})</b> {exited.join(', ') || 'None'}</span>
        <span><b>Unknown ({unknown.length})</b> {unknown.join(', ') || 'None'}</span>
        {missing}
    </>;
}

type CriteriaProps = {
    filters: DiscoveryFilterState;
    setFilters: (filters: DiscoveryFilterState) => void;
    preview?: Preview;
    mobileCount?: number;
};

export function DiscoveryScreenRules({ opener, ...props }: CriteriaProps & {
    opener: RefObject<HTMLButtonElement | null>;
}) {
    const [open, setOpen] = useState(false);
    const id = useId();
    const count = props.mobileCount ?? describeRules(props.filters.rules).length;
    function close() {
        setOpen(false);
        opener.current?.focus();
    }
    return <>
        <button ref={opener} type="button" className={styles.filterChip} aria-expanded={open} aria-controls={id}
            onClick={() => open ? close() : setOpen(true)}>{props.mobileCount !== undefined ? 'Filters' : 'More filters'}{count > 0 && ` (${count})`}</button>
        {open && <CriteriaForm key={JSON.stringify(props.filters.rules)} {...props} id={id} close={close} />}
    </>;
}

function CriteriaForm({ filters, setFilters, preview, mobileCount, id, close }: CriteriaProps & { id: string; close: () => void }) {
    const [error, setError] = useState('');
    const [draft, setDraft] = useState<ReturnType<typeof readCriteria>>();
    const mobile = mobileCount !== undefined;
    const v10 = useV10();
    const { rules } = filters;
    const advanced = rules?.trendWeight !== undefined || rules?.minRevenueGrowth !== undefined || rules?.minGrossMargin !== undefined
        || rules?.minOperatingMargin !== undefined || rules?.maxShareChange !== undefined;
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
    return <form id={id} className={discover.rules} aria-label="Screen criteria"
            onInput={event => {
                if (error) setError('');
                if (preview) setDraft(readCriteria(event.currentTarget, filters));
            }}
            onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}
            onSubmit={event => {
                event.preventDefault();
                const next = readCriteria(event.currentTarget, filters);
                if (typeof next === 'string') return setError(next);
                setFilters({ ...filters, ...next });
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
            {error ? <p role="alert">{error}</p> : preview && <section className={activeStyles.preview}
                role="status" aria-label="Rule change preview" aria-atomic="true">
                {rulePreview(preview, filters, draft)}
            </section>}
            <div>
                <button type="submit" className={styles.filterChip}>Apply filters</button>
                <button type="button" className={styles.link} onClick={close}>Cancel</button>
            </div>
        </form>;
}
