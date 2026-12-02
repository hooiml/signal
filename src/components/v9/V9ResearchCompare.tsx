'use client';

import { useEffect, useState } from 'react';
import { readResearchSnapshot } from '@/components/v8/read-research-snapshot';
import { annualMarginChangeAt, balanceGapDetail, balanceSheetCushion, compactFinancialAmount, financialPercentage } from '@/lib/research/financial-display';
import { researchListingKey } from '@/lib/research/listing-identity';
import { annualReportingDates, financialPeriodLabel, formatResearchTimestamp, researchMetricPeriodLabel } from '@/lib/research/metric-provenance';
import { researchPriceCurrency } from '@/lib/research/price-format';
import { toYahooSymbol } from '@/lib/research/yahoo-research';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import styles from './v9-research-compare.module.css';

type Listing = Pick<ResearchRecord, 'symbol' | 'market'>;
type Reading = {
    readonly snapshot: ResearchSnapshot | null;
    readonly loading: boolean;
    readonly error: string;
    readonly onRetry: () => void;
};

function useCompareReading(listing: Listing | undefined, subject: Listing & Reading): Reading {
    const symbol = listing?.symbol;
    const market = listing?.market;
    const [attempt, setAttempt] = useState(0);
    const isSubject = symbol !== undefined && market === subject.market
        && toYahooSymbol(symbol, market) === toYahooSymbol(subject.symbol, market);
    const key = symbol && market && !isSubject ? `${researchListingKey(market, symbol)}:${attempt}` : '';
    const [result, setResult] = useState<{ key: string; snapshot: ResearchSnapshot | null; error: string } | null>(null);

    useEffect(() => {
        if (!key || !symbol || !market) return;
        const controller = new AbortController();
        readResearchSnapshot(symbol, market, controller.signal).then(snapshot => {
            if (!controller.signal.aborted) setResult({ key, snapshot, error: '' });
        }).catch(() => {
            if (!controller.signal.aborted) setResult({ key, snapshot: null, error: `Reading unavailable for ${symbol} (${market}).` });
        });
        return () => controller.abort();
    }, [key, market, symbol]);

    if (isSubject) return subject;
    const current = result?.key === key ? result : null;
    return { snapshot: current?.snapshot ?? null, error: current?.error ?? '', loading: Boolean(key && !current), onRetry: () => setAttempt(value => value + 1) };
}

const price = (snapshot: ResearchSnapshot) => {
    const { price } = snapshot.quote;
    const currency = researchPriceCurrency(snapshot.quote.currency);
    return price === null || !currency ? 'Unavailable' : `${currency} ${price.toFixed(2)}`;
};
const periodCurrency = (snapshot: ResearchSnapshot, period: string | null) =>
    researchPriceCurrency(snapshot.fundamentals.history.find(row => row.reportingPeriod === period)?.currency);
const multiple = (snapshot: ResearchSnapshot, value: number | null) => {
    const currency = researchPriceCurrency(snapshot.quote.currency);
    return value === null || !currency || currency !== periodCurrency(snapshot, snapshot.valuation.reportingPeriod)
        ? 'Unavailable' : `${value.toFixed(2)}×`;
};
const balanceAmount = (snapshot: ResearchSnapshot, metric: 'cash' | 'debt') => {
    const { fundamentals } = snapshot;
    const currency = researchPriceCurrency(fundamentals.metricProvenance?.[metric].currency);
    return currency && fundamentals[metric] !== null
        ? `${compactFinancialAmount(fundamentals[metric], currency)} · ${researchMetricPeriodLabel(fundamentals, metric)}` : 'Unavailable';
};
const groups: readonly { readonly title: string; readonly metrics: readonly (readonly [string, (value: ResearchSnapshot) => string])[] }[] = [
    { title: 'Price context', metrics: [
        ['Price', price],
        ['Daily change', snapshot => financialPercentage(snapshot.quote.dailyChangePercent)],
        ['Observed', snapshot => formatResearchTimestamp(snapshot.quote.observedAt)],
    ] },
    { title: 'Margins', metrics: [
        ['Gross margin', snapshot => financialPercentage(snapshot.fundamentals.grossMarginPercent)],
        ['Operating margin', snapshot => financialPercentage(snapshot.fundamentals.operatingMarginPercent)],
        ['Annual period', snapshot => financialPeriodLabel(snapshot.fundamentals.reportingPeriod)],
    ] },
    { title: 'Balance-sheet cushion', metrics: [
        ['Cash', snapshot => balanceAmount(snapshot, 'cash')],
        ['Debt', snapshot => balanceAmount(snapshot, 'debt')],
        ['Net cash / (debt)', snapshot => {
            const cushion = balanceSheetCushion(snapshot.fundamentals);
            return cushion ? `${compactFinancialAmount(cushion.netCash, cushion.currency)} · ${cushion.reportingPeriod}`
                : `Unavailable. ${balanceGapDetail(snapshot.fundamentals)}`;
        }],
    ] },
    { title: 'Valuation multiples', metrics: [
        ['Price / earnings', snapshot => multiple(snapshot, snapshot.valuation.priceEarnings)],
        ['Price / sales', snapshot => multiple(snapshot, snapshot.valuation.priceSales)],
        ['Shares used for valuation', ({ valuation }) => valuation.shareCount != null && valuation.shareBasis
            ? `${valuation.shareCount.toLocaleString('en-US')} · ${valuation.shareBasis} · ${valuation.shareDate ?? 'Date unavailable'}` : 'Unavailable'],
        ['Annual period', snapshot => financialPeriodLabel(snapshot.valuation.reportingPeriod)],
    ] },
];

function AnnualOperatingMarginRows({ readings }: { readonly readings: readonly Reading[] }) {
    const datesByListing = readings.map(({ snapshot }) => annualReportingDates(snapshot?.fundamentals));
    const latestYear = Math.max(...datesByListing.flat().map(date => Number(date.slice(0, 4))));
    const years = Number.isFinite(latestYear) ? [latestYear - 2, latestYear - 1, latestYear] : [];

    return <tbody aria-label="Annual operating margins">
        <tr><th scope="rowgroup" colSpan={3}>Annual operating margins
            <span className={styles.periodDetail}>Fiscal year ends and changes from the prior year in percentage points (pp).</span>
        </th></tr>
        {years.map(year => <tr key={year}>
            <th scope="row">Year ended in {year}</th>
            {datesByListing.map((dates, index) => {
                const reading = readings[index];
                if (reading.loading) return <td key={index}>Loading…</td>;
                if (reading.error || (!dates.length && !reading.snapshot?.fundamentals.source)) return <td key={index}>Unavailable</td>;
                const periods = dates.filter(date => Number(date.slice(0, 4)) === year);
                if (!periods.length) return <td key={index}>No annual record</td>;
                const history = (reading.snapshot?.fundamentals.history ?? []).filter(row => dates.includes(row.reportingPeriod));
                return <td key={index}>{periods.map(date => {
                    const margin = history.find(row => row.reportingPeriod === date)?.operatingMarginPercent;
                    const change = annualMarginChangeAt(history, date, 'operatingMarginPercent');
                    return <div key={date}>
                        {margin == null ? <span>Margin unavailable</span> : <strong>{financialPercentage(margin)}</strong>}
                        <time className={styles.periodDetail} dateTime={date}>{date}</time>
                        {change && <span className={styles.periodDetail}>{change.deltaPercentagePoints.toLocaleString('en-US', { signDisplay: 'exceptZero' })} pp</span>}
                    </div>;
                })}</td>;
            })}
        </tr>)}
        {!years.length && <tr><td colSpan={3}>{readings.some(reading => reading.loading) ? 'Loading annual history…' : 'Annual history unavailable.'}</td></tr>}
    </tbody>;
}

export function V9ResearchCompare({ records, subject }: {
    readonly records: readonly ResearchRecord[] | null;
    readonly subject: Listing & Reading;
}) {
    const listed = new Set<string>();
    const options = new Map((records ?? []).filter(record => {
        const identity = researchListingKey(record.market, toYahooSymbol(record.symbol, record.market));
        if (listed.has(identity)) return false;
        listed.add(identity);
        return true;
    }).map(record => [researchListingKey(record.market, record.symbol), record]));
    const [chosenFirst, setFirst] = useState<string | null>(null);
    const [chosenSecond, setSecond] = useState('');
    const subjectListing = toYahooSymbol(subject.symbol, subject.market);
    const subjectRecord = [...options.values()].find(record => record.market === subject.market && toYahooSymbol(record.symbol, record.market) === subjectListing);
    const subjectKey = subjectRecord ? researchListingKey(subjectRecord.market, subjectRecord.symbol) : '';
    const alternatives = [...options.keys()].filter(key => key !== chosenSecond);
    const firstKey = chosenFirst !== null && alternatives.includes(chosenFirst) ? chosenFirst
        : alternatives.includes(subjectKey) ? subjectKey : alternatives[0] ?? '';
    const secondKey = chosenSecond !== firstKey && options.has(chosenSecond) ? chosenSecond : '';
    const canCompare = options.size >= 2;
    const first = useCompareReading(canCompare ? options.get(firstKey) : undefined, subject);
    const second = useCompareReading(canCompare ? options.get(secondKey) : undefined, subject);
    const columns = [
        { label: 'First stock', key: firstKey, other: secondKey, setSelected: setFirst, reading: first },
        { label: 'Second stock', key: secondKey, other: firstKey, setSelected: setSecond, reading: second },
    ];

    return <section aria-labelledby="v9-compare-title">
        <h2 id="v9-compare-title">Compare saved stocks</h2>
        {!records && <p role="status">Loading saved stocks…</p>}
        {records && !canCompare && <p className={styles.meta}>Save at least two stocks to your watchlist to compare them here.</p>}
        {canCompare && <>
            <p className={styles.meta}>Amounts stay in each stock’s reported currency. Reporting dates can differ.</p>
            <div className={styles.pickers}>
                {columns.map(({ label, key, other, setSelected, reading }) => <div key={label}>
                    <label>{label}<select value={key} onChange={event => setSelected(event.target.value)}>
                        <option value="" disabled={label === 'First stock'}>Choose a saved stock</option>
                        {[...options].map(([value, record]) => <option key={value} value={value} disabled={value === other}>
                            {record.symbol} ({record.market}) · {record.companyName}
                        </option>)}
                    </select></label>
                    {reading.loading && <p className={styles.meta} role="status">Loading {options.get(key)?.symbol}…</p>}
                    {reading.error && <p className={styles.meta} role="status">{reading.error} <button type="button" onClick={reading.onRetry}>Retry</button></p>}
                </div>)}
            </div>
            {!secondKey && <p className={styles.meta}>Choose a second saved stock to see the comparison.</p>}
            {secondKey && <div className={styles.tableScroll} role="region" aria-label="Stock comparison table" tabIndex={0}>
                <table aria-label="Saved stock comparison">
                    <thead><tr><th scope="col">Metric</th>{columns.map(({ label, key }) => {
                        const record = options.get(key);
                        return <th key={label} scope="col">{record?.symbol} ({record?.market})</th>;
                    })}</tr></thead>
                    <AnnualOperatingMarginRows readings={[first, second]} />
                    {groups.map(({ title, metrics }) => <tbody key={title}>
                        <tr><th scope="rowgroup" colSpan={3}>{title}</th></tr>
                        {metrics.map(([label, read]) => <tr key={label}>
                            <th scope="row">{label}</th>
                            {columns.map(({ label, reading }) => <td key={label}>
                                {reading.loading ? 'Loading…' : reading.snapshot ? read(reading.snapshot) : 'Unavailable'}
                            </td>)}
                        </tr>)}
                    </tbody>)}
                </table>
            </div>}
        </>}
    </section>;
}
