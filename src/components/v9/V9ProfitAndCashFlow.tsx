import { useState } from 'react';
import { businessQuality } from '@/lib/research/business-quality';
import { financialPercentage } from '@/lib/research/financial-display';
import { annualReportingDates } from '@/lib/research/metric-provenance';
import { researchPriceCurrency } from '@/lib/research/price-format';
import { toYahooSymbol } from '@/lib/research/yahoo-research';
import type { AnnualCashFlowInputs, AnnualCurrencyMismatch, ResearchFundamentalPeriod, ResearchSnapshot } from '@/lib/types/research-snapshot';
import { useV10 } from './v9-navigation';
import styles from './v9-research-compare.module.css';
import researchStyles from './v9-research.module.css';

const amountFormat = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 21 });
const compactFormat = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 4 });

function reportedAmount(value: number) {
    const exact = amountFormat.format(value);
    return Math.abs(value) >= 1_000_000 ? <abbr title={exact}>{compactFormat.format(value)}</abbr> : exact;
}

function amount(value: number | null | undefined, mismatches: readonly AnnualCurrencyMismatch[]) {
    if (value != null) return reportedAmount(value);
    if (!mismatches.length) return 'Unavailable';
    return <>{mismatches.map((item, index) => <div key={index}>
        {item.currency}{item.value != null && <> {reportedAmount(item.value)}</>}
        {item.cashFlowInputs && <CashFlowDetail inputs={item.cashFlowInputs} currency={item.currency} />}
    </div>)}
        <small className={styles.periodDetail}>Incompatible currency</small></>;
}

function periodSource(source: ResearchFundamentalPeriod['source'], supplied: string | null | undefined, providerSymbol: string) {
    const ticker = encodeURIComponent(providerSymbol);
    if (source === 'Yahoo Finance') {
        return <a href={`https://finance.yahoo.com/quote/${ticker}/financials/`} target="_blank" rel="noreferrer">Yahoo Finance financials</a>;
    }
    if (supplied && /^https:\/\/(?:(?:www\.)?sec\.gov\/Archives\/|data\.sec\.gov\/api\/xbrl\/companyfacts\/)/i.test(supplied)) {
        return <a href={supplied} target="_blank" rel="noreferrer">SEC EDGAR source</a>;
    }
    return <a href={`https://www.sec.gov/edgar/search/#/q=${ticker}`} target="_blank" rel="noreferrer">SEC EDGAR search</a>;
}

function statementRows(snapshot: ResearchSnapshot, dates: string[], now: number) {
    const { rows } = businessQuality(snapshot, now);
    // The table also includes dates with only incompatible currency observations.
    // Stop at the first gap so the bars never skip a displayed period.
    const gap = rows.findIndex(({ row }, index) => {
        const newer = rows[index - 1]?.row;
        return row.reportingPeriod !== dates[index] || newer?.comparableAnnual === false
            || (newer?.comparisonPeriod !== undefined && newer.comparisonPeriod !== row.reportingPeriod);
    });
    return gap < 0 ? rows : rows.slice(0, gap);
}

function statementTrend(snapshot: ResearchSnapshot, rows: ReturnType<typeof statementRows>) {
    if (rows.length < 2 || rows[0].income !== snapshot.fundamentals.annualNetIncome
        || rows[0].flow !== snapshot.fundamentals.freeCashFlow) return null;
    const pairs = [];
    for (const { row, income, flow } of rows) {
        if (income == null || flow == null || !Number.isFinite(income) || !Number.isFinite(flow)
            || (row.source === 'SEC EDGAR' && row.netIncomePeriodStart !== row.cashFlowInputs?.operatingStart)) break;
        pairs.push({ income, flow });
    }
    if (pairs.length < 2) return null;
    const peak = Math.max(...pairs.flatMap(({ income, flow }) => [Math.abs(income), Math.abs(flow)]));
    return { pairs, peak, currency: rows[0].row.currency };
}

function RevenueAndMargins({ rows, fundamentals, providerSymbol }: {
    rows: ReturnType<typeof statementRows>; fundamentals: ResearchSnapshot['fundamentals']; providerSymbol: string;
}) {
    if (rows.length < 2 || rows[0].row.annualRevenue !== fundamentals.annualRevenue) return null;
    const series = (field: 'annualRevenue' | 'grossMarginPercent' | 'operatingMarginPercent') => {
        const values: number[] = [];
        if (rows[0].row[field] !== fundamentals[field]) return values;
        for (const { row } of rows) {
            const value = row[field];
            if (value == null || !Number.isFinite(value)
                || (field !== 'annualRevenue' && !(row.annualRevenue != null && row.annualRevenue > 0 && Number.isFinite(row.annualRevenue)))) break;
            values.push(value);
        }
        return values.length >= 2 ? values : [];
    };
    const revenue = series('annualRevenue');
    const gross = series('grossMarginPercent');
    const operating = series('operatingMarginPercent');
    const count = Math.max(revenue.length, gross.length, operating.length);
    if (!count) return null;
    const salesPeak = Math.max(0, ...revenue.map(Math.abs));
    const marginPeak = Math.max(0, ...gross.map(Math.abs), ...operating.map(Math.abs));
    const { currency, source } = rows[0].row;
    return <section className={`${styles.profitHistory} ${researchStyles.financialHistory}`} aria-labelledby="v10-revenue-title">
        <h3 id="v10-revenue-title">Revenue and margins</h3>
        <p className={styles.meta}>{source} · Revenue in {currency}. Margins share a percentage scale.
            Bars start at zero in the center. A dash marks a missing or non-comparable value.</p>
        <div className={styles.tableScroll}>
            <table aria-labelledby="v10-revenue-title">
                <thead><tr><th scope="col">Year ended</th><th scope="col">Revenue</th>
                    <th scope="col">Gross margin</th><th scope="col">Operating margin</th></tr></thead>
                <tbody>{rows.slice(0, count).map(({ row }, index) => <tr key={row.reportingPeriod}>
                    <th scope="row"><time dateTime={row.reportingPeriod}>{row.reportingPeriod}</time>
                        <span className={styles.periodDetail}>{periodSource(source, row.sourceUrl, providerSymbol)}</span>
                    </th>
                    {[revenue, gross, operating].map((values, column) => <td key={column}>
                        {index >= values.length ? '—' : <>
                            {column === 0 ? reportedAmount(values[index]) : financialPercentage(values[index])}
                            <StatementBar value={values[index]} peak={column === 0 ? salesPeak : marginPeak} />
                        </>}
                    </td>)}
                </tr>)}</tbody>
            </table>
        </div>
    </section>;
}

function StatementBar({ value, peak }: { value: number; peak: number }) {
    const width = peak ? Math.abs(value) / peak * 50 : 0;
    return <span className={styles.statementTrack} aria-hidden="true">
        <span style={{ width: `${width}%`, left: `${value < 0 ? 50 - width : 50}%` }} />
    </span>;
}

export function V9ProfitAndCashFlow({ snapshot }: { readonly snapshot: ResearchSnapshot }) {
    const v10 = useV10();
    const [openedAt] = useState(() => Date.now());
    const { history, annualCurrencyMismatches = [] } = snapshot.fundamentals;
    const annualDates = annualReportingDates(snapshot.fundamentals).reverse();
    const dates = annualDates.slice(0, 3);
    const rows = v10 ? statementRows(snapshot, annualDates, openedAt) : [];
    const trend = statementTrend(snapshot, rows.slice(0, dates.length));
    const providerSymbol = toYahooSymbol(snapshot.symbol, snapshot.market);
    const profitTable = <section className={`${styles.profitHistory} ${researchStyles.financialHistory}`} aria-labelledby="v9-profit-title">
        <h3 id="v9-profit-title" tabIndex={-1} data-financial-evidence-anchor="">Profit and free cash flow</h3>
        {trend && <p className={styles.meta}>Both columns use the same {trend.currency} scale across {trend.pairs.length} consecutive years.
            Negative amounts extend left of zero, positive amounts right.</p>}
        {!dates.length ? <p>Annual history unavailable.</p> : <div className={styles.tableScroll}>
            <table aria-labelledby="v9-profit-title">
                <thead><tr><th scope="col">Fiscal year end</th><th scope="col">Net income</th><th scope="col">Free cash flow</th></tr></thead>
                <tbody>{dates.map((date, index) => {
                    const pair = trend?.pairs[index];
                    const period = history.find(row => row.reportingPeriod === date);
                    const mismatches = annualCurrencyMismatches.filter(item => item.reportingPeriod === date);
                    return <tr key={date}>
                        <th scope="row"><time dateTime={date}>{date}</time>
                            <span className={styles.periodDetail}>
                                {period && <><span>{researchPriceCurrency(period.currency) ?? 'Currency unavailable'}</span> · </>}
                                {periodSource(period?.source ?? snapshot.fundamentals.source ?? 'Yahoo Finance',
                                    period?.sourceUrl ?? mismatches[0]?.sourceUrl, providerSymbol)}
                            </span>
                        </th>
                        <td>{amount(period?.annualNetIncome, mismatches.filter(item => item.field === 'annualNetIncome'))}
                            {trend && pair && <StatementBar value={pair.income} peak={trend.peak} />}
                        </td>
                        <td>{amount(period?.freeCashFlow, mismatches.filter(item => item.field === 'freeCashFlow'))}
                            {trend && pair && <StatementBar value={pair.flow} peak={trend.peak} />}
                            {period?.cashFlowInputs && <CashFlowDetail inputs={period.cashFlowInputs} currency={period.currency} />}
                        </td>
                    </tr>;
                })}</tbody>
            </table>
        </div>}
    </section>;
    return <>
        {profitTable}
        {v10 && <RevenueAndMargins rows={rows} fundamentals={snapshot.fundamentals} providerSymbol={providerSymbol} />}
    </>;
}

function CashFlowDetail({ inputs, currency }: { inputs: AnnualCashFlowInputs; currency: string }) {
    if (inputs.operatingStart !== inputs.capitalStart) return <small className={styles.periodDetail}>
        {currency} fiscal periods differ. Operating cash flow starts {inputs.operatingStart}. Capital spending starts {inputs.capitalStart}.
    </small>;
    return <small className={styles.periodDetail}>
        Operating cash flow {reportedAmount(inputs.operatingCashFlow)}<br />
        Less capital spending {reportedAmount(inputs.capitalExpenditure)}
    </small>;
}
