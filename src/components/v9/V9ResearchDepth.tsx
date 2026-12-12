'use client';

import { useState } from 'react';
import { businessQuality, splitGap } from '@/lib/research/business-quality';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchChart, ResearchSnapshot } from '@/lib/types/research-snapshot';
import styles from './v9-workspace.module.css';
import css from './v9-research-depth.module.css';

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 });
const amount = (value: number | null) => value === null ? '—' : compact.format(value);
const percent = (value: number | null) => value === null ? '—' : `${value.toFixed(1)}%`;

export function V9BusinessQuality({ snapshot, now, chart }: {
    snapshot: ResearchSnapshot; now: number; chart: ResearchChart;
}) {
    const { rows, interrupted } = businessQuality(snapshot, now);
    const latest = rows[0];
    const basis = rows.find(item => item.shares)?.shares?.basis;
    const debtBasis = rows.find(item => item.netDebt !== null)?.balance.debtBasis;
    const reports = rows.reverse().map(({ row, shares, balance, netDebt, flow }) => {
        const issue = shares && (shares.basis !== basis ? 'Share basis changed'
            : splitGap(chart, row.currency, shares.previous, row.reportingPeriod));
        return { period: row.reportingPeriod, issue, values: [
            amount(row.annualRevenue), percent(row.operatingMarginPercent), amount(flow),
            percent(shares && !issue ? shares.change : null), amount(balance.debtBasis === debtBasis ? netDebt : null),
        ] };
    });
    const issues = [...new Set(reports.flatMap(report => report.issue ? [report.issue] : []))];
    return <section className={`${styles.card} ${css.quality}`} aria-label="Business quality">
        <div className={styles.sectionHead}>
            <h2>Business quality</h2>
            {latest && <p>{latest.row.currency} · {latest.row.source}</p>}
        </div>
        {!latest ? <p>No comparable dated annual statements available.</p> : <>
            <table aria-label="Annual trends by fiscal year end">
                <thead><tr><th scope="col">Year ended</th>
                    {reports.map(({ period }) => <th scope="col" key={period}>
                        <time dateTime={period}>{period.slice(0, 4)}<small>{period.slice(5)}</small></time>
                    </th>)}
                </tr></thead>
                <tbody>{['Revenue', 'Operating margin', 'Free cash flow', 'Share change', 'Net debt'].map((label, index) =>
                    <tr key={label}><th scope="row">{label}</th>
                        {reports.map(report => <td key={report.period}>{report.values[index]}</td>)}
                    </tr>)}</tbody>
            </table>
            <p>— Missing or not comparable. Negative net debt means net cash.</p>
            {interrupted && <p>Series stops at a gap in dates, currency or source.</p>}
            {issues.length > 0 && <p>Share change · {issues.join(' · ')}. {issues.includes('Split coverage incomplete')
                && 'Select 5Y on the price chart to check longer coverage.'}</p>}
            <details>
                <summary>Calculation and sources</summary>
                <p>Annual statements retrieved {formatResearchTimestamp(snapshot.fetchedAt)}. Prior years can include revisions.</p>
                <p>Yearly change in {basis ?? 'comparable'} shares can indicate dilution. Confirm the cause in the filings. Changes require matching counts and split coverage.</p>
                <p>Net debt uses {debtBasis ?? 'comparable debt'} less {latest.row.source === 'SEC EDGAR'
                    ? 'cash and equivalents from the same filing' : 'cash, equivalents and short-term investments'}.</p>
            </details>
        </>}
    </section>;
}

export function V9ResearchProgress({ snapshot, record, equity }: {
    snapshot: ResearchSnapshot; record: ResearchRecord | null; equity: boolean;
}) {
    const [checked, setChecked] = useState<string[]>([]);
    const { fundamentals, chart, valuation } = snapshot;
    const items = [
        ['Business', record?.whyInterested.trim() ? 'Saved thesis' : equity && snapshot.quote.classification?.industry
            ? snapshot.quote.classification.industry : 'How does it earn money?'],
        ['Financial health', equity && fundamentals.history.length ? 'Annual statements available' : 'Check funding and cash flow'],
        ['Price trend', chart.points.length > 1 ? 'Price history available' : 'Price history limited'],
        ['Valuation', equity && (valuation.priceEarnings !== null || valuation.priceSales !== null)
            ? 'Price ratios available' : 'What price makes sense?'],
        ['Risks', record?.bearCase.trim() ? 'Bear case saved' : 'What could go wrong?'],
        ['Exit conditions', record?.sellTrigger.trim() || record?.thesisBreak.trim() ? 'Exit criteria saved' : 'What would change your mind?'],
    ];
    return <section aria-label="Research progress" className={`${styles.card} ${css.progress}`}>
        <div className={styles.sectionHead}>
            <h2>Research progress</h2>
            <p aria-live="polite">{checked.length} of 6 checked</p>
        </div>
        <p>Check what you’ve reviewed. These optional checks reset when you leave Overview and never save a review.</p>
        <div className={css.checks}>{items.map(([label, hint]) => <label key={label}>
            <input type="checkbox" checked={checked.includes(label)} onChange={event => {
                const next = event.currentTarget.checked;
                setChecked(previous => next ? [...previous, label] : previous.filter(item => item !== label));
            }} />
            <span>{label}<small>{hint}</small></span>
        </label>)}</div>
    </section>;
}
