'use client';

import { useState } from 'react';
import { inflationSource } from '@/lib/malaysia-inflation';
import { monthWindow, tenors, trendSources, type TrendHistory, type TrendRow, type TrendSource } from '@/lib/malaysia-trends';
import { parseMarketReportDate } from '@/lib/market-observation-date';
import pulse from './v9-market-pulse.module.css';
import styles from './v10-malaysia-trends.module.css';

const views = [
    { name: 'Leading index', key: 'mei', column: 0, note: 'Tracks early signs of activity. Unexpected shocks can change the outlook.' },
    { name: 'Coincident index', key: 'mei', column: 1, note: 'Tracks activity during the reported month.' },
    { name: 'Lagging index', key: 'mei', column: 2, note: 'Tracks changes that tend to follow the economic cycle.' },
    { name: 'Unemployment', key: 'lfs', column: 0, note: 'Share of the labour force unemployed.' },
    { name: 'Industrial production', key: 'ipi', column: 0, note: 'Output in mining, manufacturing and electricity. Unadjusted index, 2015 = 100.' },
    { name: 'USD/MYR', key: 'fx', column: 0, note: 'Ringgit per US dollar at 17:00 MYT, midpoint. A rise means a weaker ringgit. Each step is one reported day.' },
    { name: 'OPR vs inflation', key: 'cpi', column: 0, note: 'Squares mark the last overnight policy rate decision in each month. Circles show annual CPI inflation for that month, released later. Figures may be revised.' },
    { name: 'MGS yield curve', key: 'mgs', column: 0, note: 'Malaysian Government Securities closing yields by tenor. Each point comes from the selected day.' },
] as const;
type View = typeof views[number];
type Point = { label: string; value: number | null; release?: string; decision?: TrendRow; years?: number };
type Histories = Partial<Record<TrendSource, TrendHistory | 'loading' | null>>;
const sourcesFor = (view: View): TrendSource[] => view.key === 'cpi' ? ['cpi', 'opr'] : [view.key];

function Chart({ points, name, format }: { points: Point[]; name: string; format: (value: number) => string }) {
    const values = points.flatMap(p => [p.value, p.decision?.values[0]]).filter((v): v is number => v != null);
    if (!values.length) return <p>No observations available.</p>;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const x = (i: number) => {
        const years = points[i].years;
        if (years) return 6 + 228 * (years - tenors[0]) / (tenors[tenors.length - 1] - tenors[0]);
        return points.length === 1 ? 120 : 6 + 228 * i / (points.length - 1);
    };
    const y = (v: number) => max === min ? 42 : 76 - 68 * (v - min) / (max - min);
    return <figure className={styles.plot}>
        <svg role="img" aria-label={name + ' from ' + points[0].label + ' to ' + points.at(-1)?.label + '. Values in the table below.'}
            viewBox="0 0 240 84">
            <path d="M6 8H234 M6 42H234 M6 76H234" stroke="var(--line)" fill="none" />
            {points.map(({ value, decision, label }, i) => {
                const previous = points[i - 1]?.value;
                const opr = decision?.values[0];
                return <g key={label}>
                    {value !== null && previous != null && <line x1={x(i - 1)} y1={y(previous)} x2={x(i)} y2={y(value)}
                        stroke="currentColor" strokeWidth="2" />}
                    {opr != null && <rect x={x(i) - 4} y={y(opr) - 4} width="8" height="8" fill="var(--ink)" />}
                    {value !== null && <circle cx={x(i)} cy={y(value)} r="2.8" fill="currentColor" />}
                </g>;
            })}
        </svg>
        <figcaption><span>{points[0].label}</span><span>{points.at(-1)?.label}</span></figcaption>
        <p>Range · {format(min)}{max !== min && ' to ' + format(max)}</p>
    </figure>;
}

function History({ view, rows, decisions }: { view: View; rows: TrendRow[]; decisions: TrendRow[] }) {
    const [tradeDate, setTradeDate] = useState('');
    const curve = view.key === 'mgs';
    const policy = view.key === 'cpi';
    const monthly = !curve && view.key !== 'fx';
    const latest = rows.at(-1);
    const common = curve ? rows.filter(row => row.values[0] != null && row.values[3] != null).at(-1) : undefined;
    const selected = rows.find(row => row.date === tradeDate) ?? common ?? latest;
    const lastMonth = [latest?.date, decisions.at(-1)?.date].filter((date): date is string => !!date).sort().at(-1);
    if (!lastMonth) return null;
    const points: Point[] = curve && selected
        ? tenors.map((year, i) => ({ label: year + 'Y', years: year, value: selected.values[i] }))
        : policy ? monthWindow(lastMonth).map(date => {
            const row = rows.find(item => item.date === date);
            const label = date.slice(0, 7);
            return { label, value: row?.values[0] ?? null, release: row?.release,
                decision: decisions.filter(item => item.date.startsWith(label)).at(-1) };
        }) : rows.map(row => ({ label: monthly ? row.date.slice(0, 7) : row.date, value: row.values[view.column], release: row.release }));
    const digits = view.key === 'fx' ? 4 : view.key === 'lfs' || policy ? 1 : view.key === 'ipi' ? 3 : 2;
    const unit = curve || policy || view.key === 'lfs' ? '%' : '';
    const format = (value: number | null) => value === null ? '—' : value.toFixed(digits) + unit;
    const reported = points.filter(p => p.value !== null);
    const last = reported.at(-1);
    const meetings = points.filter(p => p.decision?.values[0] != null);
    const meeting = meetings.at(-1)?.decision;
    const comparison = meetings.filter(p => p.value !== null).at(-1);
    const short = selected?.values[0];
    const long = selected?.values[3];
    return <>
        {curve ? <>
            <label>Trading date
                <select value={selected?.date} onChange={e => setTradeDate(e.target.value)}>
                    {[...rows].reverse().map(row => <option key={row.date}>{row.date}</option>)}
                </select>
            </label>
            <p>{rows.length} reported days through {latest?.date}. Latest shared 3Y and 10Y date · {common?.date ?? 'unavailable'}.</p>
            <p><b>10Y minus 3Y · {short != null && long != null ? Math.round((long - short) * 100) + ' bp' : 'unavailable'}</b></p>
        </> : <>
            {policy && <p><b>OPR · {meeting ? meeting.values[0]?.toFixed(2) + '%' : 'unavailable'}</b> {meeting?.date}</p>}
            <p><b>{policy ? 'CPI YoY' : view.name} · {last ? format(last.value) : 'unavailable'}</b> {last?.label}</p>
            {monthly && last && <p>Scheduled release · {last.release ?? 'unavailable'}</p>}
            {policy && <p>OPR minus CPI YoY · {comparison?.decision?.values[0] != null && comparison.value != null
                ? (comparison.decision.values[0] - comparison.value).toFixed(2) + ' percentage points in ' + comparison.label
                : 'no shared month'}</p>}
        </>}
        <Chart name={view.name} points={points} format={policy ? value => value.toFixed(2) + '%' : format} />
        <p>{policy && 'CPI · '}{reported.length} of {points.length} {curve ? 'tenors' : monthly ? 'months' : 'reported days'}
            {policy && ' · ' + meetings.length + ' months with OPR decisions'}</p>
        <p>{view.note}</p>
        {!monthly && <p>Dates show observations. Separate release dates are unavailable.</p>}
        <details className={styles.values}>
            <summary><strong>View observations</strong><span aria-hidden="true">›</span></summary>
            <table>
                <caption>{view.name}{curve && ' · ' + selected?.date} · — indicates no reading</caption>
                <thead><tr><th scope="col">{curve ? 'Tenor' : monthly ? 'Month' : 'Day'}</th>
                    <th scope="col">{policy ? 'CPI YoY' : curve ? 'Yield' : 'Value'}</th>
                    {monthly && <th scope="col">Scheduled release</th>}</tr></thead>
                <tbody>{(curve ? points : [...points].reverse()).map(p => <tr key={p.label}>
                    <th scope="row">{p.label}{p.decision && <small>OPR {p.decision.values[0] == null ? '—' : p.decision.values[0].toFixed(2) + '%'} · {p.decision.date}</small>}</th>
                    <td>{format(p.value)}</td>{monthly && <td>{p.release ?? '—'}</td>}
                </tr>)}</tbody>
            </table>
        </details>
    </>;
}

function Sources({ view }: { view: View }) {
    const dosm = !['mgs', 'fx'].includes(view.key);
    return <footer>
        {sourcesFor(view).map(key => <a key={key} href={trendSources[key]} target="_blank" rel="noreferrer">
            {key === 'opr' ? 'OPR decisions' : key === 'cpi' ? 'Headline CPI' : view.name} ↗</a>)}
        {dosm && <p>{inflationSource.publisher} · <a href="https://data.gov.my/data-catalogue/arc_dosm" target="_blank" rel="noreferrer">Release calendar ↗</a></p>}
        {view.key !== 'mgs' && <p>via data.gov.my · <a href={inflationSource.license} target="_blank" rel="noreferrer">CC BY 4.0</a> · Filtered and charted by Signal.</p>}
        {['cpi', 'mgs', 'fx'].includes(view.key) && <p>Source: Bank Negara Malaysia<br />
            Data and information are subject to <a href="https://data.bnm.gov.my/terms-of-use" target="_blank" rel="noreferrer">Terms of Use for BNM Datasets</a></p>}
    </footer>;
}

export function V10MalaysiaTrends() {
    const [index, setIndex] = useState(0);
    const [history, setHistory] = useState<Histories>({});
    const [retrying, setRetrying] = useState<Partial<Record<TrendSource, boolean>>>({});
    const view = views[index];
    async function load(source: TrendSource) {
        const previous = history[source];
        if (previous) setRetrying(old => ({ ...old, [source]: true }));
        else setHistory(old => ({ ...old, [source]: 'loading' }));
        try {
            const response = await fetch('/api/signals/malaysia-trends?source=' + source, { signal: AbortSignal.timeout(15000) });
            if (!response.ok) throw new Error();
            const data: TrendHistory = await response.json();
            const width = source === 'mgs' ? tenors.length : source === 'mei' ? 3 : 1;
            if (data?.source !== source || !Array.isArray(data.rows) || !data.rows.length || data.rows.length > 30
                || !data.rows.every((row, i) => parseMarketReportDate(row?.date) && (!i || row.date > data.rows[i - 1].date)
                    && (!row.release || parseMarketReportDate(row.release)) && Array.isArray(row.values)
                    && row.values.length === width && row.values.every(v => v === null || Number.isFinite(v)))) throw new Error();
            setHistory(old => ({ ...old, [source]: data }));
        } catch {
            if (!previous) setHistory(old => ({ ...old, [source]: null }));
        } finally {
            if (previous) setRetrying(old => ({ ...old, [source]: false }));
        }
    }
    function select(next: number) {
        setIndex(next);
        for (const source of sourcesFor(views[next])) if (history[source] === undefined) void load(source);
    }
    const rows = (source: TrendSource) => {
        const data = history[source];
        return data && data !== 'loading' ? data.rows : [];
    };
    return <details className={pulse.regime} data-testid="malaysia-trends"
        onToggle={event => { if (event.currentTarget.open) select(index); }}>
        <summary><strong>Malaysia economic trends</strong><span aria-hidden="true">›</span></summary>
        <div className={styles.dashboard}>
            <p>Context only · Excluded from the score</p>
            <label>Indicator
                <select value={index} onChange={event => select(Number(event.target.value))}>
                    {views.map((item, i) => <option key={item.name} value={i}>{item.name}</option>)}
                </select>
            </label>
            {sourcesFor(view).map(source => {
                const data = history[source];
                const name = source === 'opr' ? 'OPR' : source === 'cpi' ? 'CPI' : view.name;
                if (data === 'loading') return <p role="status" key={source}>Loading {name}…</p>;
                if (data === null || data?.calendarAvailable === false) return <p role="status" key={source}>
                    {data ? 'Release calendar' : name} unavailable. Allow 15 seconds between attempts.{' '}
                    <button type="button" disabled={retrying[source]} onClick={() => void load(source)}>
                        {retrying[source] ? 'Retrying…' : 'Retry ' + (data ? 'calendar' : name)}</button></p>;
            })}
            <History key={view.name} view={view} rows={rows(view.key)} decisions={view.key === 'cpi' ? rows('opr') : []} />
            <Sources view={view} />
        </div>
    </details>;
}
