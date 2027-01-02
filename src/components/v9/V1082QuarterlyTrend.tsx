import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { ResearchQuarterlyTrend, SecQuarter } from '@/lib/types/research-snapshot';
import { quarterlyChanges } from '@/lib/research/v1082-quarterly-trend';
import styles from './v9-workspace.module.css';
import local from './v1082-quarterly-trend.module.css';

const signed = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const amount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 20 });
const labels = { sales: 'Sales growth', margin: 'Operating margin change' };
type Metric = keyof typeof labels;
type Slot = ResearchQuarterlyTrend['quarters'][number];
type EvidenceSlot = Slot | { fiscalPeriod: Slot['fiscalPeriod']; comparison: NonNullable<Slot['comparison']> };
type Point = { slot: Slot; metric: Metric; opener: HTMLButtonElement };

function quarterLabel(slot: EvidenceSlot) {
    return 'fiscalYear' in slot ? `${slot.fiscalPeriod} FY${slot.fiscalYear}`
        : `${slot.fiscalPeriod} ended ${slot.comparison.current.end}`;
}

function reading(value: number | null, metric: Metric) {
    return value === null ? 'Unavailable' : signed.format(value) + (metric === 'sales' ? '%' : ' pp');
}

function calculation(pair: Slot['comparison'], metric: Metric, value: number | null) {
    if (!pair) return 'This snapshot lacks comparable evidence for this quarter.';
    const { current, prior } = pair;
    if (!prior) return 'A comparable year-ago quarter is unavailable.';
    if (prior.revenue <= 0) return 'Year-ago sales must be positive for this comparison.';
    const sales = amount.format(current.revenue);
    const previous = amount.format(prior.revenue);
    if (metric === 'margin') {
        if (current.revenue <= 0) return 'Current sales must be positive to calculate operating margin.';
        if (current.operatingIncome === null && prior.operatingIncome === null) return 'Operating income is unavailable for both periods.';
        if (current.operatingIncome === null) return 'Current operating income is unavailable.';
        if (prior.operatingIncome === null) return 'Year-ago operating income is unavailable.';
        if (value !== null) return <>Operating income divided by sales, compared in percentage points.<br />
            ({amount.format(current.operatingIncome)} ÷ {sales} − {amount.format(prior.operatingIncome)} ÷ {previous}) × 100 = {reading(value, metric)}</>;
    } else if (value !== null) {
        return `(${sales} − ${previous}) ÷ ${previous} × 100 = ${reading(value, metric)}`;
    }
    return 'The change is outside the supported range.';
}

function Filing({ row, cik, label }: { row: SecQuarter; cik: string; label: string }) {
    const href = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${row.accession.replaceAll('-', '')}/${row.accession}-index.html`;
    return <a href={href} target="_blank" rel="noopener noreferrer">{label} · {row.form} filed {row.filed}</a>;
}

export function QuarterEvidence({ slot, metric, symbol, onClose }: {
    readonly slot: EvidenceSlot;
    readonly metric: Metric;
    readonly symbol: string;
    readonly onClose: () => void;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    useLayoutEffect(() => { dialog.current?.showModal(); }, []);
    const pair = slot.comparison;
    const value = quarterlyChanges(pair)[metric];
    const shared = pair && pair.prior?.accession === pair.current.accession;
    return <dialog ref={dialog} className={local.dialog} aria-labelledby="quarter-evidence-title" onClose={onClose}>
        <header>
            <h3 id="quarter-evidence-title">{symbol} · {quarterLabel(slot)}<br />{labels[metric]} · {reading(value, metric)}</h3>
            <button type="button" className={styles.ghostBtn} onClick={() => dialog.current?.close()}>Close</button>
        </header>
        <p>{calculation(pair, metric, value)}</p>
        {pair && <>
            {[pair.current, pair.prior].map((row, index) => row && <div className={local.period} key={row.end}>
                <strong>{index ? 'Year ago' : 'Current'} · {row.start} to {row.end}</strong>
                <div>Sales · USD {amount.format(row.revenue)}</div>
                {metric === 'margin' && <div>Operating income · {row.operatingIncome === null
                    ? 'Unavailable' : `USD ${amount.format(row.operatingIncome)}`}</div>}
            </div>)}
            <Filing label={shared ? 'Both periods' : 'Current'} row={pair.current} cik={pair.cik} />
            {pair.prior && !shared && <Filing label="Year ago" row={pair.prior} cik={pair.cik} />}
        </>}
    </dialog>;
}

export function QuarterlySummary({ slot, symbol }: {
    readonly slot: EvidenceSlot;
    readonly symbol: string;
}) {
    const [selected, setSelected] = useState<Pick<Point, 'metric' | 'opener'> | null>(null);
    const quarter = quarterLabel(slot);
    const changes = quarterlyChanges(slot.comparison);
    return <div className={local.summary} role="group" aria-label="Quarterly changes">
        <span>{quarter} · Year over year</span>
        {(['sales', 'margin'] as const).map(metric => {
            const value = changes[metric];
            const text = value === null ? `No ${slot.fiscalPeriod} comparison` : reading(value, metric);
            return <button key={metric} type="button" aria-haspopup="dialog"
                aria-label={`${labels[metric]} ${text}, ${quarter} year over year`}
                onClick={event => setSelected({ metric, opener: event.currentTarget })}>
                <span>{metric === 'sales' ? 'Sales growth' : 'Operating margin'}</span>
                <strong>{text}</strong>
            </button>;
        })}
        {selected && <QuarterEvidence slot={slot} metric={selected.metric} symbol={symbol} onClose={() => {
            selected.opener.focus();
            setSelected(null);
        }} />}
    </div>;
}

function TrendRow({ slots, metric, onOpen }: {
    readonly slots: readonly Slot[];
    readonly metric: Metric;
    readonly onOpen: (point: Point) => void;
}) {
    const values = slots.map(slot => quarterlyChanges(slot.comparison)[metric]);
    const peak = Math.max(...values.map(value => Math.abs(value ?? 0)));
    return <tbody>
        <tr><th colSpan={4} scope="rowgroup">{labels[metric]}</th></tr>
        <tr>{values.map((value, i) => <td key={i}>
            <button type="button" className={local.point} aria-haspopup="dialog"
                aria-label={`${labels[metric]}, ${slots[i].fiscalPeriod} FY${slots[i].fiscalYear}, ${reading(value, metric)}`}
                onClick={event => onOpen({ slot: slots[i], metric, opener: event.currentTarget })}>
                <span className={local.track} aria-hidden="true">
                    {value !== null && <span data-direction={value > 0 ? 'up' : value < 0 ? 'down' : 'flat'}
                        style={{ height: value === 0 ? '2px' : `${Math.abs(value) / peak * 50}%` }} />}
                </span>
                {value === null ? <span aria-label="Unavailable">—</span> : reading(value, metric)}
            </button>
        </td>)}</tr>
    </tbody>;
}

export function V1082QuarterlyTrend({ trend, symbol, backToSummary }: {
    readonly trend?: ResearchQuarterlyTrend;
    readonly symbol: string;
    readonly backToSummary?: ReactNode;
}) {
    const [point, setPoint] = useState<Point | null>(null);
    return <section id="v10-quarterly-trend" tabIndex={-1} className={`${styles.card} ${local.panel}`} aria-label="Quarterly trend">
        <h2>Quarterly trend</h2>
        {trend ? <>
            <p>Each quarter compared with a year earlier · SEC reporting period ended {trend.through}</p>
            <p>Select a figure or dash to check the evidence.</p>
            <table aria-label="Year-over-year changes by fiscal quarter">
                <thead><tr>{trend.quarters.map(slot => <th key={slot.fiscalPeriod} scope="col">
                    {slot.fiscalPeriod} <span>FY{slot.fiscalYear}</span>
                </th>)}</tr></thead>
                <TrendRow slots={trend.quarters} metric="sales" onOpen={setPoint} />
                <TrendRow slots={trend.quarters} metric="margin" onOpen={setPoint} />
            </table>
            <p>pp = percentage points · Each row has its own scale. A dash means no comparable figure.</p>
            {point && <QuarterEvidence slot={point.slot} metric={point.metric} symbol={symbol} onClose={() => {
                point.opener.focus();
                setPoint(null);
            }} />}
        </> : <p>Quarterly trend unavailable for this snapshot.</p>}
        {backToSummary}
    </section>;
}
