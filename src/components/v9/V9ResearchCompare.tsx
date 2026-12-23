'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ResearchSecurityLookup } from '@/components/shared/ResearchSecurityLookup';
import { readResearchSnapshot } from '@/components/shared/read-research-snapshot';
import { comparisonListingKey as providerListingKey } from '@/lib/research/comparison-pins';
import { annualMarginChangeAt, balanceGapDetail, balanceSheetCushion, compactFinancialAmount, financialPercentage } from '@/lib/research/financial-display';
import { companyResearchScope, verifiedResearchInstrument, type ResearchInstrument } from '@/lib/research/instrument-classification';
import { researchListingKey } from '@/lib/research/listing-identity';
import { annualReportingDates, financialPeriodLabel, formatResearchTimestamp, researchMetricPeriodLabel } from '@/lib/research/metric-provenance';
import { researchPriceCurrency } from '@/lib/research/price-format';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { V9ComparisonPins } from './V9ComparisonPins';
import { ResearchLoadingStatus, ResearchSkeletonLine } from './V9ResearchLoading';
import styles from './v9-research-compare.module.css';
import researchStyles from './v9-research.module.css';
import workspace from './v9-workspace.module.css';

type Listing = Pick<ResearchRecord, 'symbol' | 'market'>;
type Reading = {
    readonly snapshot: ResearchSnapshot | null;
    readonly instrument: ResearchInstrument;
    readonly loading: boolean;
    readonly error: string;
    readonly onRetry: () => void;
};
type SelectionParam = 'compareFirst' | 'comparePeer';
type MetricScope = 'quote' | 'company';

const listingKey = ({ market, symbol }: Listing) => researchListingKey(market, symbol);

function changeSelection(param: SelectionParam, value: string) {
    const url = new URL(window.location.href);
    if (value) url.searchParams.set(param, value);
    else url.searchParams.delete(param);
    window.history.replaceState(null, '', url);
}

function useCompareReading(listing: Listing | undefined, subject: Listing & Reading): Reading {
    const symbol = listing?.symbol;
    const market = listing?.market;
    const [attempt, setAttempt] = useState(0);
    const isSubject = listing && providerListingKey(listing) === providerListingKey(subject);
    const key = symbol && market && !isSubject ? `${researchListingKey(market, symbol)}:${attempt}` : '';
    const [result, setResult] = useState<(Pick<Reading, 'snapshot' | 'instrument' | 'error'> & { key: string }) | null>(null);

    useEffect(() => {
        if (!key || !symbol || !market) return;
        const controller = new AbortController();
        readResearchSnapshot(symbol, market, controller.signal).then(snapshot => {
            if (!controller.signal.aborted) setResult({ key, snapshot, instrument: verifiedResearchInstrument(snapshot.quote, Date.now()), error: '' });
        }).catch(() => {
            if (!controller.signal.aborted) setResult({ key, snapshot: null, instrument: 'unknown', error: `Reading unavailable for ${symbol} (${market}).` });
        });
        return () => controller.abort();
    }, [key, market, symbol]);

    if (isSubject) return subject;
    const current = result?.key === key ? result : null;
    return {
        snapshot: current?.snapshot ?? null,
        instrument: current?.instrument ?? 'unknown',
        error: current?.error ?? '',
        loading: Boolean(key && !current),
        onRetry: () => setAttempt(value => value + 1),
    };
}

function readingValue(reading: Reading, scope: MetricScope, format: (snapshot: ResearchSnapshot) => ReactNode): ReactNode {
    if (reading.loading) return <ResearchSkeletonLine className={researchStyles.compareLoadingValue} />;
    if (!reading.snapshot || reading.error) return 'Unavailable';
    if (scope === 'company' && reading.instrument !== 'EQUITY') {
        return reading.instrument === 'ETF' ? 'Not applicable' : 'Classification unverified';
    }
    return format(reading.snapshot);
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
const groups: readonly { readonly title: string; readonly scope: MetricScope; readonly metrics: readonly (readonly [string, (value: ResearchSnapshot) => string])[] }[] = [
    { title: 'Price context', scope: 'quote', metrics: [
        ['Price', price],
        ['Daily change', snapshot => financialPercentage(snapshot.quote.dailyChangePercent)],
        ['Observed', snapshot => formatResearchTimestamp(snapshot.quote.observedAt)],
    ] },
    { title: 'Margins', scope: 'company', metrics: [
        ['Gross margin', snapshot => financialPercentage(snapshot.fundamentals.grossMarginPercent)],
        ['Operating margin', snapshot => financialPercentage(snapshot.fundamentals.operatingMarginPercent)],
        ['Annual period', snapshot => financialPeriodLabel(snapshot.fundamentals.reportingPeriod)],
    ] },
    { title: 'Balance-sheet cushion', scope: 'company', metrics: [
        ['Cash', snapshot => balanceAmount(snapshot, 'cash')],
        ['Debt', snapshot => balanceAmount(snapshot, 'debt')],
        ['Net cash / (debt)', snapshot => {
            const cushion = balanceSheetCushion(snapshot.fundamentals);
            return cushion ? `${compactFinancialAmount(cushion.netCash, cushion.currency)} · ${cushion.reportingPeriod}`
                : `Unavailable. ${balanceGapDetail(snapshot.fundamentals)}`;
        }],
    ] },
    { title: 'Valuation multiples', scope: 'company', metrics: [
        ['Price / earnings', snapshot => multiple(snapshot, snapshot.valuation.priceEarnings)],
        ['Price / sales', snapshot => multiple(snapshot, snapshot.valuation.priceSales)],
        ['Shares used for valuation', ({ valuation }) => valuation.shareCount != null && valuation.shareBasis
            ? `${valuation.shareCount.toLocaleString('en-US')} · ${valuation.shareBasis} · ${valuation.shareDate ?? 'Date unavailable'}` : 'Unavailable'],
        ['Annual period', snapshot => financialPeriodLabel(snapshot.valuation.reportingPeriod)],
    ] },
];

function AnnualOperatingMarginRows({ readings }: { readonly readings: readonly Reading[] }) {
    const datesByListing = readings.map(({ snapshot, instrument, loading, error }) =>
        instrument === 'EQUITY' && !loading && !error ? annualReportingDates(snapshot?.fundamentals) : []);
    const latestYear = Math.max(...datesByListing.flat().map(date => Number(date.slice(0, 4))));
    const years = Number.isFinite(latestYear) ? [latestYear - 2, latestYear - 1, latestYear] : [];
    const waitingForPeriods = years.length === 0 && readings.some(reading => reading.loading);

    return <tbody aria-label="Annual operating margins">
        <tr><th scope="rowgroup" colSpan={3}>Annual operating margins
            <span className={styles.periodDetail}>Fiscal year ends and changes from the prior year in percentage points (pp).</span>
        </th></tr>
        {waitingForPeriods && [0, 1, 2].map(row => <tr key={row} aria-hidden="true">
            <td><ResearchSkeletonLine className={researchStyles.compareLoadingValue} /></td>
            <td><ResearchSkeletonLine className={researchStyles.compareLoadingValue} /></td>
            <td><ResearchSkeletonLine className={researchStyles.compareLoadingValue} /></td>
        </tr>)}
        {years.map(year => <tr key={year}>
            <th scope="row">Year ended in {year}</th>
            {datesByListing.map((dates, index) => <td key={index}>{readingValue(readings[index], 'company', ({ fundamentals }) => {
                if (!dates.length && !fundamentals.source) return 'Unavailable';
                const periods = dates.filter(date => Number(date.slice(0, 4)) === year);
                if (!periods.length) return 'No annual record';
                const history = fundamentals.history.filter(row => dates.includes(row.reportingPeriod));
                return periods.map(date => {
                    const margin = history.find(row => row.reportingPeriod === date)?.operatingMarginPercent;
                    const change = annualMarginChangeAt(history, date, 'operatingMarginPercent');
                    return <div key={date}>
                        {margin == null ? <span>Margin unavailable</span> : <strong>{financialPercentage(margin)}</strong>}
                        <time className={styles.periodDetail} dateTime={date}>{date}</time>
                        {change && <span className={styles.periodDetail}>{change.deltaPercentagePoints.toLocaleString('en-US', { signDisplay: 'exceptZero' })} pp</span>}
                    </div>;
                });
            })}</td>)}
        </tr>)}
        {!years.length && <tr><th scope="row">Annual history</th>
            {readings.map((reading, index) => <td key={index}>{readingValue(reading, 'company', () => 'Unavailable')}</td>)}
        </tr>}
    </tbody>;
}

export function V9ResearchCompare({ records, subject, suggestions, firstChoice, peerChoice, overviewHref }: {
    readonly records: readonly ResearchRecord[] | null;
    readonly subject: Listing & Reading;
    readonly suggestions: readonly string[];
    readonly firstChoice?: Listing;
    readonly peerChoice?: Listing;
    readonly overviewHref: string;
}) {
    const subjectIdentity = providerListingKey(subject);
    const firstListing = firstChoice && providerListingKey(firstChoice) !== subjectIdentity ? firstChoice : subject;
    const otherListing = peerChoice && providerListingKey(peerChoice) === subjectIdentity ? subject : peerChoice;
    const secondListing = otherListing && providerListingKey(otherListing) !== providerListingKey(firstListing) ? otherListing : undefined;
    const firstKey = listingKey(firstListing);
    const secondKey = secondListing ? listingKey(secondListing) : '';
    const suggested = suggestions.map(symbol => ({ symbol, market: subject.market }));
    const suggestedIdentities = new Set(suggested.map(providerListingKey));
    const savedNames = new Map<string, string>();
    for (const record of records ?? []) {
        const identity = providerListingKey(record);
        if (!savedNames.has(identity)) savedNames.set(identity, record.companyName);
    }
    const options = new Map<string, Listing>();
    for (const listing of [subject, firstListing, secondListing, ...(records ?? []), ...suggested]) {
        if (!listing) continue;
        const identity = providerListingKey(listing);
        if (!options.has(identity)) options.set(identity, listing);
    }
    const first = useCompareReading(firstListing, subject);
    const second = useCompareReading(secondListing, subject);
    const [finding, setFinding] = useState(false);
    const [duplicate, setDuplicate] = useState('');
    const lookup = useRef<HTMLDivElement>(null);
    const findButton = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (finding) lookup.current?.querySelector('input')?.focus();
    }, [finding]);
    function closeLookup() {
        setFinding(false);
        setDuplicate('');
        findButton.current?.focus();
    }
    const columns = [
        { label: 'First stock', param: 'compareFirst', listing: firstListing, key: firstKey, other: secondKey, reading: first },
        { label: 'Second stock', param: 'comparePeer', listing: secondListing, key: secondKey, other: firstKey, reading: second },
    ] as const;

    return <section className={researchStyles.comparison} aria-labelledby="v9-compare-title">
        <h2 id="v9-compare-title">Compare stocks</h2>
        <p className={styles.meta}>Amounts stay in each stock’s reported currency. Reporting dates can differ.</p>
        {!records && <ResearchLoadingStatus>Loading saved stocks…</ResearchLoadingStatus>}
        <div className={styles.pickers}>
            {columns.map(({ label, param, listing, key, other, reading }) => <div key={label}>
                <label>{label}<select value={key} onChange={event => {
                    setDuplicate('');
                    changeSelection(param, event.target.value);
                }}>
                    {param === 'comparePeer' && <option value="">Choose a stock</option>}
                    {[...options].map(([identity, option]) => {
                        const value = listingKey(option);
                        const name = savedNames.get(identity) ?? (identity === subjectIdentity ? subject.snapshot?.quote.name : null);
                        const isSuggestion = identity !== subjectIdentity && !savedNames.has(identity) && suggestedIdentities.has(identity);
                        return <option key={value} value={value} disabled={value === other}>
                            {option.symbol} ({option.market}){name && name !== option.symbol ? ` · ${name}` : ''}{isSuggestion ? ' · Suggested' : ''}
                        </option>;
                    })}
                </select></label>
                {param === 'comparePeer' && <button type="button" className={styles.findPeer} ref={findButton} aria-expanded={finding}
                    onClick={() => finding ? closeLookup() : setFinding(true)}>Search for another stock</button>}
                {reading.loading && <ResearchLoadingStatus>Loading {listing?.symbol} ({listing?.market})…</ResearchLoadingStatus>}
                {reading.error && <p className={styles.meta} role="status">{reading.error} <button type="button" onClick={reading.onRetry}>Retry</button></p>}
                {reading.snapshot && !reading.loading && !reading.error && reading.instrument !== 'EQUITY' && <p className={styles.meta}>
                    {reading.instrument === 'ETF' && <strong>Fund benchmark · </strong>}{companyResearchScope[reading.instrument]}
                </p>}
            </div>)}
        </div>
        {finding && <div ref={lookup} className={workspace.securityLookup} role="group" aria-label="Search for a second stock"
            onChange={() => setDuplicate('')}
            onKeyDown={event => { if (event.key === 'Escape') closeLookup(); }}>
            <ResearchSecurityLookup initialMarket={firstListing.market} inferBursaTicker onSelect={(symbol, market) => {
                if (providerListingKey({ symbol, market }) === providerListingKey(firstListing)) {
                    setDuplicate(`${symbol} (${market}) is already the first stock. Choose a different listing.`);
                    return;
                }
                changeSelection('comparePeer', researchListingKey(market, symbol));
                closeLookup();
            }} />
            {duplicate && <p role="alert" className={styles.meta}>{duplicate}</p>}
        </div>}
        {!secondListing && !finding && <p className={styles.meta}>Choose a saved or suggested listing, or search for another stock by market.</p>}
        {records && !savedNames.has(subjectIdentity) && <p className={styles.meta}><Link href={overviewHref}>Save {subject.symbol} from Overview</Link></p>}
        <V9ComparisonPins pair={secondListing ? [firstListing, secondListing] : undefined} />
        {secondListing && <div className={styles.tableScroll} role="region" aria-label="Stock comparison table" tabIndex={0}>
            <table aria-label="Stock comparison">
                <thead><tr><th scope="col">Metric</th><th scope="col">{firstListing.symbol} ({firstListing.market})</th><th scope="col">{secondListing.symbol} ({secondListing.market})</th></tr></thead>
                <AnnualOperatingMarginRows readings={[first, second]} />
                {groups.map(({ title, scope, metrics }) => <tbody key={title}>
                    <tr><th scope="rowgroup" colSpan={3}>{title}</th></tr>
                    {metrics.map(([label, read]) => <tr key={label}>
                        <th scope="row">{label}</th>
                        {columns.map(({ label, reading }) => <td key={label}>
                            {readingValue(reading, scope, read)}
                        </td>)}
                    </tr>)}
                </tbody>)}
            </table>
        </div>}
    </section>;
}
