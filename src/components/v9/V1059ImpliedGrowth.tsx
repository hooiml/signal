'use client';

import { useState } from 'react';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { formatResearchPrice } from '@/lib/research/price-format';
import { earningsGrowthSensitivity, impliedGrowthBasis } from '@/lib/research/v1059-implied-growth';
import styles from './research-valuation-v9.module.css';
import sensitivity from './v1085-sensitivity.module.css';

const amount = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 6 });
const growth = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const title = 'What does this price imply?';
const defaults = { multiple: '15', years: '5' };
const duration = (years: number) => `${years} ${years === 1 ? 'year' : 'years'}`;

export function V1059ImpliedGrowth({ snapshot }: { snapshot: ResearchSnapshot }) {
    const [now] = useState(() => Date.now());
    const [{ multiple, years }, setInputs] = useState(defaults);
    const data = impliedGrowthBasis(snapshot, now);
    if (typeof data === 'string') return <section className={styles.section} aria-label={title}>
        <div className={styles.titleGroup}><h3>{title}</h3><p>Scenario unavailable. {data}</p></div>
    </section>;

    const grid = earningsGrowthSensitivity(data.marketCap, data.income, Number(multiple), Number(years));
    const result = grid?.selected;
    const horizon = Number(years);
    const past = data.history.find(item => item.years === horizon);
    return <section className={styles.section} aria-label={title}>
        <div className={styles.titleGroup}>
            <h3>{title}</h3>
            <p>All scenarios hold {snapshot.symbol} at <strong>{formatResearchPrice(data.price, data.currency)}</strong> (Yahoo Finance, {data.day} UTC)
                and keep <strong>{data.shares.toLocaleString()} shares</strong> fixed. No discounting or dividends.</p>
            <p>Select a growth rate in the table or enter your own assumptions. These examples provide no forecast or recommendation.</p>
        </div>
        <div className={styles.inputGrid}>
            <label className={styles.field}>
                <span>Terminal P/E (×)</span>
                <input className={styles.input} type="number" inputMode="decimal" min="1" max="100" step="any"
                    required value={multiple} onChange={event => setInputs({ multiple: event.target.value, years })} />
            </label>
            <label className={styles.field}>
                <span>Horizon (years)</span>
                <input className={styles.input} type="number" inputMode="numeric" min="1" max="10" step="1"
                    required value={years} onChange={event => setInputs({ multiple, years: event.target.value })} />
            </label>
            <button type="button" className={`${styles.retryBtn} ${sensitivity.reset}`} onClick={() => setInputs(defaults)}>
                Reset to {defaults.multiple}×, {defaults.years} years
            </button>
        </div>
        {grid && <div className={sensitivity.comparison}>
            <table className={styles.sensitivityTable}>
                <caption>Required annual net income growth</caption>
                <thead><tr>
                    <th scope="col">Terminal P/E</th>
                    {grid.horizons.map(year => <th key={year} scope="col">{duration(year)}</th>)}
                </tr></thead>
                <tbody>{grid.rows.map(row => <tr key={row.multiple}>
                    <th scope="row">{row.multiple}×</th>
                    {row.cells.map(cell => <td key={cell.years} aria-current={cell.current || undefined}
                        className={cell.current ? styles.centerValue : undefined}>
                        {cell.annualPercent === null ? 'Unavailable' : <button type="button"
                            aria-pressed={cell.current}
                            aria-label={`${growth.format(cell.annualPercent)}% per year at ${row.multiple}× terminal P/E over ${duration(cell.years)}`}
                            onClick={() => setInputs({ multiple: String(row.multiple), years: String(cell.years) })}>
                            {growth.format(cell.annualPercent)}%
                        </button>}
                    </td>)}
                </tr>)}</tbody>
            </table>
        </div>}
        <div className={styles.titleGroup} role="status" aria-atomic="true">
            {result ? <>
                <strong>Selected · {Number(multiple)}× terminal P/E · {duration(horizon)}</strong>
                <p>Required growth · <strong>{growth.format(result.annualPercent)}% per year</strong></p>
                <p>Annual net income would need to {result.annualPercent < 0 ? 'fall to' : result.annualPercent > 0 ? 'rise to' : 'stay at'}{' '}
                    <strong>{amount.format(result.requiredIncome)} {data.currency}</strong> by year {horizon},
                    from {amount.format(data.income)} {data.currency} for the year ended {data.period}.</p>
                {past ? <p>{growth.format(result.annualPercent - past.annualPercent)} percentage points vs. the {horizon}-year historical rate
                    {' '}({growth.format(past.annualPercent)}% per year).</p>
                    : <p>{horizon === 3 || horizon === 5 ? `No comparable ${horizon}-year history.`
                        : 'Historical comparisons cover only 3 or 5 years.'}</p>}
            </> : <p>Enter a P/E of 1–100 and a whole number of years from 1 to 10.</p>}
        </div>
        {result && data.history.length > 0 && <div className={styles.titleGroup} role="group" aria-label="Historical net income growth">
            <h3>Historical net income growth</h3>
            {data.history.map(item => <p key={item.years}>
                <strong>{item.years} years · {growth.format(item.annualPercent)}% per year</strong>{' '}
                ({item.start} to {data.period})
            </p>)}
            <p>These historical rates do not predict future earnings.</p>
        </div>}
        <details className={styles.calculation}>
            <summary>Calculation and assumptions</summary>
            <p>Required net income = quoted price × shares ÷ terminal P/E.
                Annual growth = (required net income ÷ latest annual net income)^(1 ÷ years) − 1.</p>
            <p>Historical growth = (latest annual net income ÷ earlier annual net income)^(1 ÷ years) − 1.
                Each comparison needs consecutive fiscal years, the same definition of net income and a positive starting value.</p>
            <p>{data.source} annual earnings · {data.basis} as of {data.shareDate} · {data.shares.toLocaleString()} shares.
                The latest fiscal year is the starting point. The calculation assumes no dilution or buybacks.</p>
            <p>This exercise uses no analyst forecast or target price. Changes here are temporary and independent of your valuation plan.</p>
        </details>
    </section>;
}
