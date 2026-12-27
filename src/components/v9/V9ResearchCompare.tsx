'use client';

import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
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
import { useV10, V9Navigation } from './v9-navigation';
import { V10IssuerMark } from './V10IssuerMark';
import { V1060TradeOffs } from './V1060TradeOffs';
import { V1088ComparisonSummary } from './V1088ComparisonSummary';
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

function changeSelection(changes: Partial<Record<SelectionParam, string>>) {
    const url = new URL(window.location.href);
    for (const [param, value] of Object.entries(changes)) {
        if (value) url.searchParams.set(param, value);
        else url.searchParams.delete(param);
    }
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
const range52 = (snapshot: ResearchSnapshot) => {
    const currency = researchPriceCurrency(snapshot.quote.currency);
    const { low52Week, high52Week } = snapshot.technicals;
    return currency && low52Week != null && high52Week != null
        ? `${currency} ${low52Week.toFixed(2)} – ${high52Week.toFixed(2)}` : 'Unavailable';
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

export function V9ResearchCompare({ records, subject, suggestions, firstChoice, peerChoice, overviewHref, watchlistHref }: {
    readonly records: readonly ResearchRecord[] | null;
    readonly subject: Listing & Reading;
    readonly suggestions: readonly string[];
    readonly firstChoice?: Listing;
    readonly peerChoice?: Listing;
    readonly overviewHref: string;
    readonly watchlistHref?: string;
}) {
    const v10 = useV10();
    const href = useContext(V9Navigation)!;
    const subjectIdentity = providerListingKey(subject);
    const firstListing = firstChoice && (v10 || providerListingKey(firstChoice) !== subjectIdentity) ? firstChoice : subject;
    const otherListing = !v10 && peerChoice && providerListingKey(peerChoice) === subjectIdentity ? subject : peerChoice;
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
    const pairOptions = v10 ? [firstListing, secondListing, subject] : [subject, firstListing, secondListing];
    for (const listing of [...pairOptions, ...(records ?? []), ...suggested]) {
        if (!listing) continue;
        const identity = providerListingKey(listing);
        if (!options.has(identity)) options.set(identity, listing);
    }
    const first = useCompareReading(firstListing, subject);
    const second = useCompareReading(secondListing, subject);
    const [finding, setFinding] = useState<SelectionParam | null>(null);
    const [addingThird, setAddingThird] = useState(false);
    const [includeSubject, setIncludeSubject] = useState(false);
    const subjectSlot = providerListingKey(firstListing) === subjectIdentity ? 'compareFirst'
        : secondListing && providerListingKey(secondListing) === subjectIdentity ? 'comparePeer' : null;
    const third = v10 && secondListing && !subjectSlot && includeSubject;
    const [duplicate, setDuplicate] = useState('');
    const lookup = useRef<HTMLDivElement>(null);
    const findButton = useRef<HTMLButtonElement | null>(null);
    useEffect(() => {
        if (finding) lookup.current?.querySelector('input')?.focus();
    }, [finding]);
    function closeLookup() {
        setFinding(null);
        setAddingThird(false);
        setDuplicate('');
        findButton.current?.focus();
    }
    function choose(param: SelectionParam, value: string, fromLookup = false) {
        setDuplicate('');
        if (addingThird) setIncludeSubject(true);
        else if (!value || value === listingKey(subject)) setIncludeSubject(false);
        changeSelection({ [param]: value });
        if (v10 || fromLookup) closeLookup();
    }
    const columns = [
        { label: 'First stock', param: 'compareFirst', listing: firstListing, key: firstKey, other: secondKey, reading: first },
        { label: 'Second stock', param: 'comparePeer', listing: secondListing, key: secondKey, other: firstKey, reading: second },
    ] as const;

    const quoteCurrencies = [first, second].map(reading => researchPriceCurrency(reading.snapshot?.quote.currency));
    const mixedCurrencies = secondListing && quoteCurrencies.every(Boolean) && quoteCurrencies[0] !== quoteCurrencies[1];
    const renderMetrics = (title: string, scope: MetricScope, metrics: (typeof groups)[number]['metrics']) => <tbody key={title}>
        <tr><th scope="rowgroup" colSpan={3}>{title}</th></tr>
        {metrics.map(([label, read]) => <tr key={label}>
            <th scope="row">{label}</th>
            {columns.map(({ label: column, reading }) => <td key={column}
                data-direction={v10 && label === 'Daily change' && reading.snapshot?.quote.dailyChangePercent
                    ? reading.snapshot.quote.dailyChangePercent > 0 ? 'up' : 'down' : undefined}>
                {readingValue(reading, scope, read)}
            </td>)}
        </tr>)}
    </tbody>;
    return <section className={`${researchStyles.comparison} ${v10 ? styles.v10Compare : ''}`} aria-labelledby="v9-compare-title">
        {v10 ? <div className={styles.compareHead}>
            <h2 id="v9-compare-title">{secondListing ? `${firstListing.symbol} (${firstListing.market}) / ${secondListing.symbol} (${secondListing.market})` : 'Choose a pair'}</h2>
            {watchlistHref && <Link href={watchlistHref}>Watchlist</Link>}
        </div> : <>
            <h2 id="v9-compare-title">Compare stocks</h2>
            <p className={styles.meta}>Amounts stay in each stock’s reported currency. Reporting dates can differ.</p>
        </>}
        {!records && <ResearchLoadingStatus>Loading saved stocks…</ResearchLoadingStatus>}
        <div className={styles.pickers}>
            {columns.map(({ label, param, listing, key, other, reading }) => <div key={label} className={v10 ? styles.pairCard : undefined}>
                {v10 && <div className={styles.pairHeading}>
                    <h3>{label}</h3>
                    <button type="button" className={styles.findPeer} aria-expanded={finding === param}
                        aria-label={`${listing ? 'Change' : 'Choose'} ${label.toLowerCase()}`}
                        onClick={event => {
                            findButton.current = event.currentTarget;
                            if (finding === param) closeLookup();
                            else { setAddingThird(false); setDuplicate(''); setFinding(param); }
                        }}>{listing ? 'Change' : 'Choose stock'}</button>
                </div>}
                {v10 && listing && <div className={styles.pairIdentity}>
                    <V10IssuerMark symbol={listing.symbol} size={29} />
                    <span><strong>{listing.symbol} · {listing.market}</strong>
                        <small>{reading.snapshot?.quote.name ?? savedNames.get(providerListingKey(listing))}</small></span>
                    <span className={styles.pairPrice}><strong>{readingValue(reading, 'quote', price)}</strong>
                        {reading.snapshot?.quote.dailyChangePercent != null && <small data-direction={reading.snapshot.quote.dailyChangePercent >= 0 ? 'up' : 'down'}>
                            {financialPercentage(reading.snapshot.quote.dailyChangePercent)}
                        </small>}</span>
                </div>}
                {v10 && !listing && <p className={styles.meta}>Search by company, ticker or market.</p>}
                {v10 && listing && <div className={styles.pairFooter}>
                    <small>{reading.snapshot ? formatResearchTimestamp(reading.snapshot.quote.observedAt) : ''}</small>
                    <Link href={href('research', {
                        ticker: listing.symbol, market: listing.market,
                        ...(secondListing && { compareFirst: firstKey, comparePeer: secondKey }),
                    })}>Open research</Link>
                </div>}
                {(!v10 || finding === param) && <label>{v10 ? 'Saved and suggested stocks' : label}<select value={key} onChange={event => choose(param, event.target.value)}>
                    {param === 'comparePeer' && !addingThird && <option value="">Choose a stock</option>}
                    {[...options].map(([identity, option]) => {
                        const value = listingKey(option);
                        const name = savedNames.get(identity) ?? (identity === subjectIdentity ? subject.snapshot?.quote.name : null);
                        const isSuggestion = identity !== subjectIdentity && !savedNames.has(identity) && suggestedIdentities.has(identity);
                        return <option key={value} value={value} disabled={value === other}>
                            {option.symbol} ({option.market}){name && name !== option.symbol ? ` · ${name}` : ''}{isSuggestion ? ' · Suggested' : ''}
                        </option>;
                    })}
                </select></label>}
                {!v10 && param === 'comparePeer' && <button type="button" className={styles.findPeer} ref={findButton} aria-expanded={!!finding}
                    onClick={() => finding ? closeLookup() : setFinding('comparePeer')}>Search for another stock</button>}
                {reading.loading && <ResearchLoadingStatus>Loading {listing?.symbol} ({listing?.market})…</ResearchLoadingStatus>}
                {reading.error && <p className={styles.meta} role="status">{reading.error} <button type="button" onClick={reading.onRetry}>Retry</button></p>}
                {reading.snapshot && !reading.loading && !reading.error && reading.instrument !== 'EQUITY' && <p className={styles.meta}>
                    {reading.instrument === 'ETF' && <strong>Fund benchmark · </strong>}{companyResearchScope[reading.instrument]}
                </p>}
            </div>)}
        </div>
        {finding && <div ref={lookup} className={`${workspace.securityLookup} ${v10 ? styles.compareLookup : ''}`} role="group"
            aria-label={finding === 'compareFirst' ? 'Search for a first stock' : 'Search for a second stock'}
            onChange={() => setDuplicate('')}
            onKeyDown={event => { if (event.key === 'Escape') closeLookup(); }}>
            {addingThird && <p className={styles.meta}>Choose a new {finding === 'compareFirst' ? 'first' : 'second'} stock.
                {' '}{subject.symbol} stays in the summary as the third stock. The table and pins use the new pair.</p>}
            <ResearchSecurityLookup initialMarket={firstListing.market} inferBursaTicker onSelect={(symbol, market) => {
                const other = finding === 'compareFirst' ? secondListing : firstListing;
                if (addingThird && providerListingKey({ symbol, market }) === subjectIdentity) {
                    setDuplicate(`${symbol} (${market}) is already in the summary. Choose a different listing.`);
                    return;
                }
                if (other && providerListingKey({ symbol, market }) === providerListingKey(other)) {
                    setDuplicate(`${symbol} (${market}) is already the ${finding === 'compareFirst' ? 'second' : 'first'} stock. Choose a different listing.`);
                    return;
                }
                choose(finding, researchListingKey(market, symbol), true);
            }} />
            {duplicate && <p role="alert" className={styles.meta}>{duplicate}</p>}
        </div>}
        {!secondListing && !finding && (v10 ? <div className={styles.emptyPair}>
            <h3>Choose a second stock</h3>
            <p>Select a different listing to see the side-by-side metrics.</p>
            <button type="button" onClick={event => { findButton.current = event.currentTarget; setFinding('comparePeer'); }}>Search for a stock</button>
        </div> : <p className={styles.meta}>Choose a saved or suggested listing, or search for another stock by market.</p>)}
        {!v10 && records && !savedNames.has(subjectIdentity) && <p className={styles.meta}><Link href={overviewHref}>Save {subject.symbol} from Overview</Link></p>}
        {v10 ? <div className={styles.pairTools}>
            {secondListing && <div>
                <button type="button" onClick={() => {
                    if (finding) closeLookup();
                    changeSelection({ compareFirst: secondKey, comparePeer: firstKey });
                }}>Swap stocks</button>
                <button type="button" onClick={() => {
                    setIncludeSubject(false);
                    if (finding) closeLookup();
                    changeSelection({ comparePeer: '' });
                }}>Clear second stock</button>
                <button type="button" aria-expanded={subjectSlot ? addingThird : undefined} onClick={event => {
                    if (!subjectSlot) { setIncludeSubject(!includeSubject); return; }
                    if (addingThird) { closeLookup(); return; }
                    findButton.current = event.currentTarget;
                    setDuplicate('');
                    setAddingThird(true);
                    setFinding(subjectSlot);
                }}>{subjectSlot ? addingThird ? 'Cancel third stock' : 'Compare three stocks'
                    : third ? `Remove ${subject.symbol} from summary` : `Include ${subject.symbol} as third stock`}</button>
            </div>}
            <V9ComparisonPins pair={secondListing ? [firstListing, secondListing] : undefined} />
        </div> : <V9ComparisonPins pair={secondListing ? [firstListing, secondListing] : undefined} />}
        {v10 && secondListing && <aside className={styles.comparisonNotice}>
            <V1088ComparisonSummary first={first} second={second}
                usPair={!third && firstListing.market === 'US' && secondListing.market === 'US'}>
                <V1060TradeOffs selections={[
                    { ...first, symbol: firstListing.symbol }, { ...second, symbol: secondListing.symbol },
                    ...(third ? [subject] : []),
                ]} />
            </V1088ComparisonSummary>
            {third && <p>The table and pins cover the first two stocks only.
                {subject.error && <button type="button" onClick={subject.onRetry}>Retry {subject.symbol}</button>}</p>}
            {mixedCurrencies && <strong>Different quote currencies</strong>}
            <p>{mixedCurrencies ? `Prices stay in ${quoteCurrencies[0]} and ${quoteCurrencies[1]}. ` : ''}Quote dates and fiscal year ends can differ by listing.</p>
        </aside>}
        {secondListing && <div className={styles.tableScroll} role="region" aria-label="Stock comparison table" tabIndex={0}>
            {v10 && <div className={styles.tableHeading}><h3>Comparison metrics</h3><p>Values use each listing’s currency and reporting period.</p></div>}
            <table aria-label="Stock comparison">
                <thead><tr><th scope="col">Metric</th>
                    {v10 ? columns.map(({ label, listing }, index) => <th scope="col" key={label}>
                        {listing?.symbol}
                        <small className={styles.periodDetail}>{listing?.market}{quoteCurrencies[index] ? ` · ${quoteCurrencies[index]}` : ''}</small>
                    </th>) : <><th scope="col">{firstListing.symbol} ({firstListing.market})</th><th scope="col">{secondListing.symbol} ({secondListing.market})</th></>}
                </tr></thead>
                {!v10 && <AnnualOperatingMarginRows readings={[first, second]} />}
                {groups.map(({ title, scope, metrics }) => title === 'Margins' && v10
                    ? [renderMetrics(title, scope, metrics), <AnnualOperatingMarginRows key="annual" readings={[first, second]} />]
                    : renderMetrics(title, scope, title === 'Price context' && v10 ? [...metrics, ['52-week range', range52]] : metrics))}
            </table>
        </div>}
    </section>;
}
