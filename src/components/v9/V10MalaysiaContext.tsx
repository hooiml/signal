'use client';

import { useState, type ReactNode } from 'react';
import { inflationSource, malaysiaInflation, type InflationMonth } from '@/lib/malaysia-inflation';
import { marketTimestampLabel } from '@/lib/market-display';
import type { MalaysiaRatesContext } from '@/lib/types/market-context';
import pulse from './v9-market-pulse.module.css';
import styles from './v10-malaysia-context.module.css';

const bnm = 'https://financialmarkets.bnm.gov.my/benchmark-yields';
const month = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const percent = (value: number | null) => value === null ? '—' : value.toFixed(1) + '%';

function InflationHistory({ months }: { months: InflationMonth[] }) {
    const [latest, previous] = months;
    const current = latest.inflation_yoy;
    const prior = previous.inflation_yoy;
    let trend = current === null ? 'Annual change unavailable' : `${percent(current)} year on year`;
    if (current !== null && prior !== null) {
        const change = current === prior ? 'unchanged'
            : `${current > prior ? 'up' : 'down'} ${Math.abs(current - prior).toFixed(1)} percentage points`;
        trend += `, ${change} from ${month.format(new Date(previous.date))}`;
    }
    return <>
        <p><b>Headline inflation · {month.format(new Date(latest.date))}</b><br />{trend}.</p>
        <table>
            <caption>Overall CPI change · year on year (YoY) and month on month (MoM)</caption>
            <thead><tr><th scope="col">Month</th><th scope="col">YoY</th><th scope="col">MoM</th></tr></thead>
            <tbody>{months.map(row => <tr key={row.date}>
                <th scope="row"><time dateTime={row.date.slice(0, 7)}>{month.format(new Date(row.date))}</time></th>
                <td>{percent(row.inflation_yoy)}</td><td>{percent(row.inflation_mom)}</td>
            </tr>)}</tbody>
        </table>
        {months.some(row => row.inflation_yoy === null || row.inflation_mom === null) && <p>— Data unavailable</p>}
    </>;
}

export function V10MalaysiaContext({ rates, children }: { rates: MalaysiaRatesContext | null; children?: ReactNode }) {
    const [months, setMonths] = useState<InflationMonth[] | 'loading' | null>(null);
    async function load() {
        setMonths('loading');
        try {
            const response = await fetch('/api/signals/malaysia-inflation', { signal: AbortSignal.timeout(10_000) });
            setMonths(response.ok ? malaysiaInflation((await response.json())?.months) : []);
        } catch {
            setMonths([]);
        }
    }
    return <details className={pulse.regime} data-testid="malaysia-context"
        onToggle={event => { if (event.currentTarget.open && months === null) void load(); }}>
        <summary><strong>Malaysia inflation &amp; rates</strong><span aria-hidden="true">›</span></summary>
        <div className={styles.context}>
            <p>Context only · Excluded from the score</p>
            {children ?? (rates?.source_url === bnm ? <>
                <p><b>Overnight policy rate · {rates.opr_pct.toFixed(2)}%</b><br />
                    As of {marketTimestampLabel(rates.opr_report_date)}</p>
                <p><b>Government bond yields</b><br />
                    3Y {rates.mgs_3y_pct.toFixed(2)}% · 10Y {rates.mgs_10y_pct.toFixed(2)}%<br />
                    Traded {marketTimestampLabel(rates.report_date)}</p>
                <p>Legacy snapshot · Freshness unknown.</p>
                <p>Source: Bank Negara Malaysia<br />Data and information are subject to <a href="https://data.bnm.gov.my/terms-of-use"
                    target="_blank" rel="noreferrer">Terms of Use for BNM Datasets</a></p>
            </> : <p>Policy rate and bond yields unavailable.</p>)}
            {months === null || months === 'loading' ? <p role="status">Loading inflation history…</p>
                : months.length ? <InflationHistory months={months} />
                    : <p role="status">Inflation history unavailable. <button type="button" onClick={load}>Retry</button></p>}
            <p><a href={inflationSource.url} target="_blank" rel="noreferrer">{inflationSource.publisher} via data.gov.my ↗</a>
                {' · '}<a href={inflationSource.license} target="_blank" rel="noreferrer">CC BY 4.0</a> · {inflationSource.changes}</p>
        </div>
    </details>;
}
