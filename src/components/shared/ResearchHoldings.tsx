'use client';

import { useContext, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { buildPortfolioActualSummary, groupPortfolioHoldingsByStock, parsePortfolioFiniteNumber, portfolioActualWeightPercent,
    portfolioHoldingIdentity, reconcilePortfolioHoldings, type PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import {
    downloadPortfolioTemplate,
    loadPortfolioHoldingsSnapshot,
    PORTFOLIO_HOLDINGS_CHANGE_EVENT,
    savePortfolioHoldingsSnapshot,
    type PortfolioHoldingsLoadResult,
} from '@/lib/portfolio/holdings-client';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import type { V9QuoteBatchStatus } from '@/components/v9/useV9QuoteBatch';
import { useV10, V9Navigation } from '@/components/v9/v9-navigation';
import { V10Holdings } from '@/components/v9/V10Holdings';
import type { MatchHolding, SaveHolding } from '@/components/v9/V10HoldingDetails';
import { V9HoldingsEarnings } from '@/components/v9/V9HoldingsEarnings';
import { V9ImportHealth } from '@/components/v9/V9ImportHealth';
import type { V9AlertsScanState } from '@/components/v9/useV9AlertsScan';
import { V9HoldingContributors } from '@/components/v9/V9HoldingContributors';
import { V9HoldingsResearchReadiness, type HoldingsResearchReadinessContext } from '@/components/v9/V9HoldingsResearchReadiness';
import styles from './research-holdings.module.css';
import { V9PortfolioLoading } from '../v9/V9PortfolioLoading';
import portfolio from '../v9/v9-portfolio.module.css';
import { V8EmptyState } from './Primitives';
import type { ReactNode } from 'react';

type HoldingsState = { readonly status: 'loading' } | PortfolioHoldingsLoadResult;
const importHref = '/research?workspace=portfolio';
const formatMoney = (value: number, currency: string) =>
    new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
const formatSignedMoney = (value: number, currency: string) =>
    `${value >= 0 ? '+' : '−'}${formatMoney(Math.abs(value), currency)}`;
const formatDate = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};
const sourceOf = (row: { readonly provenanceLabel: string; readonly importedAt: string }) => `${row.provenanceLabel} · ${formatDate(row.importedAt)}`;

function QuoteObservation({ timestamp }: { readonly timestamp: string }) {
    return <time dateTime={timestamp}>{formatResearchTimestamp(timestamp)}</time>;
}

function observationAge(observedAt: string, now: number): string {
    const minutes = Math.floor((now - Date.parse(observedAt)) / 60_000);
    if (minutes < 0) return 'age unavailable';
    if (minutes === 0) return 'less than a minute ago';
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    const [count, unit] = days ? [days, 'day'] : hours ? [hours, 'hour'] : [minutes, 'minute'];
    return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
}

function HoldingQuoteEvidence({ row, recordsAvailable, quoteStatus }: {
    readonly row: PortfolioReconciledHolding;
    readonly recordsAvailable: boolean;
    readonly quoteStatus?: V9QuoteBatchStatus;
}) {
    switch (row.unpricedReason) {
        case null:
            return row.quoteObservedAt ? <QuoteObservation timestamp={row.quoteObservedAt} /> : 'Observation date unavailable';
        case 'unmatched-listing':
            return recordsAvailable ? 'No saved listing match' : 'Saved listings unavailable';
        case 'missing-currency':
            return 'Quote currency unavailable';
        case 'currency-mismatch':
            return 'Quote currency mismatch';
        case 'missing-quote':
            if (quoteStatus === 'loading') return 'Loading quote…';
            if (quoteStatus === 'error') return 'Quote request failed';
            return 'No price quote available';
    }
}

export function ResearchHoldingsV8({
    records,
    alerts,
    onOpen,
    quotes,
    quoteStatus,
    onRetryQuotes,
    editDeviceHoldings = false,
    guestBookmarks = false,
    onMatchHolding,
    readiness,
    unpricedOnly = false,
}: {
    readonly records: readonly ResearchRecord[] | null;
    readonly alerts?: V9AlertsScanState;
    readonly onOpen: (symbol: string, market: ResearchMarket) => void;
    readonly quotes?: ReadonlyMap<string, ResearchSnapshot['quote']>;
    readonly quoteStatus?: V9QuoteBatchStatus;
    readonly onRetryQuotes?: () => void;
    readonly editDeviceHoldings?: boolean;
    readonly guestBookmarks?: boolean;
    readonly onMatchHolding?: MatchHolding;
    readonly unpricedOnly?: boolean;
    readonly readiness?: HoldingsResearchReadinessContext;
}) {
    const v9Href = useContext(V9Navigation);
    const v10 = useV10();
    const [state, setState] = useState<HoldingsState>({ status: 'loading' });
    const [groupBy, setGroupBy] = useState<'account' | 'stock'>('account');
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const refresh = () => setState(loadPortfolioHoldingsSnapshot());
        refresh();
        window.addEventListener('storage', refresh);
        window.addEventListener(PORTFOLIO_HOLDINGS_CHANGE_EVENT, refresh);
        return () => {
            window.removeEventListener('storage', refresh);
            window.removeEventListener(PORTFOLIO_HOLDINGS_CHANGE_EVENT, refresh);
        };
    }, []);

    const showPricing = quotes !== undefined;
    const snapshot = state.status === 'ready' ? state.snapshot : null;
    const reconciled = useMemo(() => snapshot
        ? reconcilePortfolioHoldings(snapshot, records ?? [], quotes)
        : [], [quotes, records, snapshot]);
    const unpricedPending = unpricedOnly && (readiness?.recordsStatus === 'loading' || quoteStatus === 'loading');
    const visibleRows = unpricedPending ? [] : unpricedOnly ? reconciled.filter(row => row.marketValue === null) : reconciled;
    const summaries = useMemo(() => snapshot
        ? buildPortfolioActualSummary(snapshot, reconciled)
        : [], [reconciled, snapshot]);
    const summaryByCurrency = useMemo(() => new Map(summaries.map(summary => [summary.currency, summary])), [summaries]);
    const hasAnyPriced = reconciled.some(row => row.currentPrice !== null);
    const latestObservation = reconciled.reduce<string | null>((latest, { quoteObservedAt }) => {
        if (!quoteObservedAt) return latest;
        return !latest || Date.parse(quoteObservedAt) > Date.parse(latest) ? quoteObservedAt : latest;
    }, null);
    useEffect(() => {
        if (!latestObservation) return;
        const timer = window.setInterval(() => setNow(Date.now()), 60_000);
        return () => window.clearInterval(timer);
    }, [latestObservation]);

    // One import shares one source, stated once; mixed sources keep a source on every row.
    const sources = useMemo(() => snapshot
        ? [...new Set([...snapshot.holdings, ...snapshot.cashBalances].map(sourceOf))]
        : [], [snapshot]);
    const perRowSource = sources.length > 1;
    const first = snapshot?.holdings[0] ?? snapshot?.cashBalances[0];
    // A source imported at the snapshot's own time needs no second timestamp.
    const sharedSource = !first || perRowSource ? '' : first.importedAt === snapshot?.updatedAt ? first.provenanceLabel : sources[0];
    // Currency totals carry cash; retain its rows when the shared header cannot state their source.
    const showCashAccounts = snapshot !== null && snapshot.cashBalances.length > 0
        && (perRowSource || new Set(snapshot.cashBalances.map(cash => cash.accountLabel)).size > 1 || !snapshot.holdings.length);

    const hasEntries = snapshot !== null && (snapshot.holdings.length > 0 || snapshot.cashBalances.length > 0);
    const emptyMessage = state.status === 'empty' ? 'No holdings have been imported in this browser.'
        : snapshot && !hasEntries && !unpricedOnly ? 'The saved snapshot contains no holdings or cash balances.' : null;
    const showValueOverview = Boolean(v9Href && hasEntries && !unpricedOnly);
    const importLink = v10 && v9Href && !editDeviceHoldings
        ? <Link className={styles.action} href={v9Href('portfolio', { tab: 'manage' })}>Manage portfolio</Link>
        : v9Href
        ? <Link className={emptyMessage ? portfolio.holdingsEmptyAction : showValueOverview ? styles.textAction : styles.action}
            href={v9Href('portfolio', { tab: 'manage' }) + '#portfolio-import-title'}>
            {emptyMessage ? 'Import holdings' : 'Import or update holdings'}
            {showValueOverview && <span aria-hidden="true"> →</span>}
        </Link>
        : <a className={styles.action} href={importHref} target="_blank" rel="noreferrer">Import or update holdings</a>;
    const pricingStatus = records === null ? 'Saved listings unavailable for pricing'
        : quoteStatus === 'loading' ? 'Loading quotes…'
            : quoteStatus === 'error' ? 'Quote request failed. Showing cost basis.'
                : latestObservation ? <>Latest priced holding quote observed <QuoteObservation timestamp={latestObservation} /> ({observationAge(latestObservation, now)})</>
                    : hasAnyPriced ? 'Quote observation dates unavailable'
                        : 'No eligible quotes for these holdings';

    const snapshotDetails = <>
        {snapshot && <p>Snapshot updated {formatDate(snapshot.updatedAt)}{sharedSource ? ` · ${sharedSource}` : ''}{showValueOverview ? '' : ' · Saved on this device'}{showPricing ? '' : ' · Prices not loaded'}</p>}
        {showPricing && snapshot && snapshot.holdings.length > 0 && <>
            <p role="status">{pricingStatus}</p>
            {quoteStatus === 'error' && onRetryQuotes && <button type="button" className={styles.action} onClick={onRetryQuotes}>Retry quotes</button>}
        </>}
    </>;

    if (v10 && v9Href && snapshot && state.status === 'ready' && hasEntries) {
        const evidence = (row: PortfolioReconciledHolding) =>
            <HoldingQuoteEvidence row={row} recordsAvailable={records !== null} quoteStatus={quoteStatus} />;
        return <V10Holdings key={String(editDeviceHoldings)} rows={reconciled} summaries={summaries} readiness={readiness}
            snapshot={snapshot} guestBookmarks={guestBookmarks} onEdit={editDeviceHoldings ? editHolding : undefined}
            onMatch={readiness?.recordsStatus === 'ready' ? onMatchHolding : undefined}
            quotes={quotes} quoteStatus={quoteStatus} onRetryQuotes={onRetryQuotes} unpricedOnly={unpricedOnly} href={v9Href} onOpen={onOpen}
            evidence={evidence} byStock={(positions, positionAction) => <HoldingsByStock rows={positions}
                recordsAvailable={records !== null} quoteStatus={quoteStatus} positionAction={positionAction} />}>
            <div className={styles.valueMetadata}>{snapshotDetails}</div>
            {!unpricedOnly && <>
                {readiness && !guestBookmarks && <V9HoldingsResearchReadiness rows={reconciled} quoteStatus={quoteStatus} {...readiness} />}
                <V9ImportHealth snapshot={snapshot} previous={state.previous} invalidPrevious={state.invalidPrevious} rows={reconciled} now={now}
                    pricing={readiness?.recordsStatus === 'error' || quoteStatus === 'error' ? 'error'
                        : !records || quoteStatus === 'loading' ? 'loading' : 'ready'} />
                {snapshot.holdings.length > 0 && records && quoteStatus !== 'loading' &&
                    <V9HoldingContributors rows={reconciled} quoteEvidence={evidence} />}
                {snapshot.holdings.length > 0 && <V9HoldingsEarnings records={records} rows={reconciled} summaries={summaries}
                    href={v9Href} alerts={alerts} quotes={quotes} quotesLoading={quoteStatus === 'loading'}
                    recordsFailed={readiness?.recordsStatus === 'error'} />}
            </>}
        </V10Holdings>;
    }

    return <section className={styles.root} data-workspace={v9Href ? 'v9' : undefined} aria-labelledby="research-holdings-title">
        {showValueOverview ? <header className={`${styles.header} ${styles.valueHeader}`}>
            <h2 id="research-holdings-title">Value by currency</h2>
            {importLink}
            <div className={styles.valueMetadata}>{snapshotDetails}</div>
        </header> : !(v9Href && emptyMessage) && <header className={styles.header}>
            <div>
                <h2 id="research-holdings-title">{unpricedOnly ? 'Unpriced holdings' : 'Holdings'}</h2>
                {v9Href && unpricedOnly && <Link className={styles.action} href={v9Href('portfolio')}>Show all holdings</Link>}
                {snapshotDetails}
            </div>
            {hasEntries ? importLink : null}
        </header>}
        {state.status === 'loading' ? v9Href
            ? <V9PortfolioLoading message="Loading saved holdings…" />
            : <p role="status" className={styles.state}>Loading saved holdings…</p> : null}
        {emptyMessage && (v9Href ? <div className={styles.emptyOverview}>
            <h2 id="research-holdings-title">No holdings yet</h2>
            {snapshot && <>{snapshotDetails}<p>{emptyMessage}</p></>}
            <p>Download the CSV template, replace the example rows with your holdings, then import the file to preview it. You choose when to save it in this browser.</p>
            <div className={styles.emptyActions}>
                {importLink}
                <button type="button" className={styles.textAction} onClick={downloadPortfolioTemplate}>Download CSV template</button>
            </div>
            <details className={styles.emptyPrerequisites}>
                <summary>What do I need?</summary>
                <p>Each holding needs an account label, symbol, market (US or MY), quantity, average cost and currency (USD or MYR). Cash rows are optional.</p>
                <p>Price scenarios need priced holdings. Factor exposure needs matching saved stocks with factor assumptions.</p>
            </details>
        </div> : <V8EmptyState className={styles.state} message={emptyMessage} action={importLink} />)}
        {state.status === 'invalid' || state.status === 'unavailable' ? <p className={styles.state} role="alert">{state.message} {importLink}</p> : null}
        {snapshot && !(v9Href && emptyMessage) ? <>
            {unpricedPending ? <V9PortfolioLoading message="Checking which holdings are unpriced…" layout="matrix" />
                : unpricedOnly && !visibleRows.length && <p role="status">No unpriced positions in this snapshot.</p>}
            {records === null ? <p className={styles.note}>Research matches are unavailable until the watchlist is loaded.</p> : null}
            <div className={showValueOverview ? styles.metricsDeck : undefined}>
                {!unpricedOnly && summaries.length > 0 ? <section className={showValueOverview ? styles.currencyTotals : styles.summaries} aria-label="Totals by currency">
                    {summaries.map(summary => {
                        const pricedRows = showPricing
                            ? reconciled.filter(row => row.holding.currency === summary.currency && row.marketValue !== null)
                            : [];
                        const pricedCostBasis = pricedRows.reduce((total, row) => total + row.costBasis, 0);
                        const unrealizedPl = Number((summary.knownMarketValue - pricedCostBasis).toFixed(2));
                        const unrealizedPct = pricedCostBasis > 0 ? (unrealizedPl / pricedCostBasis) * 100 : null;
                        const profitLoss = <b className={styles.plValue} data-tone={unrealizedPl >= 0 ? 'up' : 'down'}>
                            {formatSignedMoney(unrealizedPl, summary.currency)}
                            {unrealizedPct !== null ? ` (${unrealizedPct >= 0 ? '+' : '−'}${Math.abs(unrealizedPct).toFixed(1)}%)` : ''}
                        </b>;
                        if (showValueOverview) {
                            const unpriced = summary.missingMarketValues;
                            const total = pricedRows.length + unpriced;
                            const loadingPrices = quoteStatus === 'loading' || readiness?.recordsStatus === 'loading';
                            const money = (value: number) => formatMoney(value, summary.currency);
                            return <section className={styles.currencyValue} key={summary.currency} data-testid={`holdings-currency-${summary.currency}`}>
                                <header>
                                    <h3>{summary.currency}</h3>
                                    <span className={styles.priceCoverage} data-partial={(unpriced > 0 && !loadingPrices) || undefined}>
                                        {total === 0 ? 'Cash only' : loadingPrices ? 'Checking prices…'
                                            : quoteStatus === 'error' || readiness?.recordsStatus === 'error' || records === null ? 'Prices unavailable'
                                            : `${unpriced > 0 ? `${unpriced} unpriced · ` : ''}${pricedRows.length} of ${total} priced`}
                                    </span>
                                </header>
                                {pricedRows.length > 0 ? <>
                                    <p className={styles.valuation}><span>Value of priced holdings</span><b>{money(summary.knownMarketValue)}</b></p>
                                    <p><span>Cost of priced holdings</span><b>{money(pricedCostBasis)}</b></p>
                                    <p><span>Unrealized P/L (priced)</span>{profitLoss}</p>
                                </> : total > 0 && <p><span>Cost of all holdings</span><b>{money(summary.costBasis)}</b></p>}
                                <p><span>Cash</span><b>{money(summary.cashBalance)}</b></p>
                                {pricedRows.length > 0 && unpriced > 0 && <details className={styles.unpricedCost}>
                                    <summary>Cost of all holdings · {money(summary.costBasis)}</summary>
                                    <p><span>Cost of unpriced holdings</span><b>{money(summary.costBasis - pricedCostBasis)}</b></p>
                                </details>}
                            </section>;
                        }
                        return <section className={styles.summary} key={summary.currency}>
                            <h3>{summary.currency} totals</h3>
                            {showPricing && pricedRows.length > 0 ? <>
                                <p className={styles.valuation}><span>Known market value</span><b>{formatMoney(summary.knownMarketValue, summary.currency)}</b></p>
                                <p><span>Cost basis</span><b>{formatMoney(summary.costBasis, summary.currency)}</b></p>
                                <p><span>Cash</span><b>{formatMoney(summary.cashBalance, summary.currency)}</b></p>
                                <p>
                                    <span>{summary.missingMarketValues > 0 ? 'Unrealized P/L (priced)' : 'Unrealized P/L'}</span>
                                    {profitLoss}
                                </p>
                                {summary.missingMarketValues > 0 ? <p><span>Holdings without current price</span><b>{summary.missingMarketValues}</b></p> : null}
                            </> : <>
                                <p className={styles.valuation}><span>Cost basis</span><b>{formatMoney(summary.costBasis, summary.currency)}</b></p>
                                <p><span>Cash</span><b>{formatMoney(summary.cashBalance, summary.currency)}</b></p>
                                <p><span>Holdings without current price</span><b>{summary.missingMarketValues}</b></p>
                            </>}
                        </section>;
                    })}
                </section> : null}
                {!unpricedOnly && readiness && <V9HoldingsResearchReadiness rows={reconciled} quoteStatus={quoteStatus} {...readiness} />}
            </div>
            {!unpricedOnly && v9Href && state.status === 'ready' && <V9ImportHealth
                snapshot={snapshot} previous={state.previous} invalidPrevious={state.invalidPrevious} rows={reconciled} now={now}
                pricing={readiness?.recordsStatus === 'error' || quoteStatus === 'error' ? 'error'
                    : !records || quoteStatus === 'loading' ? 'loading' : 'ready'} />}
            {!unpricedOnly && v9Href && snapshot.holdings.length > 0 && records && quoteStatus !== 'loading' &&
                <V9HoldingContributors rows={reconciled} quoteEvidence={row =>
                    <HoldingQuoteEvidence row={row} recordsAvailable quoteStatus={quoteStatus} />} />}
            {!unpricedOnly && v9Href && snapshot.holdings.length > 0 && <V9HoldingsEarnings
                records={records} rows={reconciled} summaries={summaries} href={v9Href} alerts={alerts}
                quotes={quotes} quotesLoading={quoteStatus === 'loading'}
                recordsFailed={readiness?.recordsStatus === 'error'} />}
            {v9Href && visibleRows.length > 0 && <fieldset className={styles.groupBy}>
                <legend>Group holdings</legend>
                <label><input type="radio" name="group-holdings" checked={groupBy === 'account'} onChange={() => setGroupBy('account')} /> By account</label>
                <label><input type="radio" name="group-holdings" checked={groupBy === 'stock'} onChange={() => setGroupBy('stock')} /> By stock</label>
            </fieldset>}
            {v9Href && groupBy === 'stock' && visibleRows.length > 0 ? <HoldingsByStock rows={visibleRows} recordsAvailable={records !== null} quoteStatus={quoteStatus} /> :
            visibleRows.length ? <div className={styles.tableWrap} role="region" aria-label="Imported holdings table" tabIndex={0}>
                <table>
                    <caption className={styles.visuallyHidden}>{unpricedOnly ? 'Unpriced holdings by account' : showPricing && hasAnyPriced ? 'Imported holdings with priced values' : 'Imported holdings at cost'}</caption>
                    <thead><tr><th>Account</th><th>Stock</th><th className={styles.num}>Quantity</th><th className={styles.num}>Average cost</th><th className={styles.num}>Cost basis</th>{showPricing ? <><th className={styles.num}>Price</th><th className={styles.num}>Market value</th><th className={styles.num}>Weight</th><th>Quote observation</th></> : null}{perRowSource ? <th>Source</th> : null}</tr></thead>
                    <tbody>{visibleRows.map(row => {
                        const summary = summaryByCurrency.get(row.holding.currency);
                        const weight = showPricing && summary ? portfolioActualWeightPercent(row, summary) : null;
                        return <tr key={`${row.holding.accountLabel}:${row.holding.market}:${row.holding.symbol}`}>
                            <td>{row.holding.accountLabel}</td>
                            <th scope="row">{records !== null && row.researchRecord
                                ? <button type="button" className={styles.stockLink} onClick={() => onOpen(row.holding.symbol, row.holding.market)}>{row.holding.symbol}</button>
                                : <span>{row.holding.symbol}</span>}
                                <small>{row.holding.market}{!showPricing && records !== null && !row.researchRecord ? <> · <span>No saved match</span></> : null}</small></th>
                            <td className={styles.num}>{row.holding.quantity}</td>
                            <td className={styles.num}>{formatMoney(row.holding.averageCost, row.holding.currency)}</td>
                            <td className={styles.num}>{formatMoney(row.costBasis, row.holding.currency)}</td>
                            {showPricing ? <>
                                <td className={styles.num}>{row.currentPrice !== null ? formatMoney(row.currentPrice, row.holding.currency) : '—'}</td>
                                <td className={styles.num}>{row.marketValue !== null ? formatMoney(row.marketValue, row.holding.currency) : '—'}</td>
                                <td className={styles.num}>{weight !== null ? <>{weight.toFixed(1)}%
                                    {v9Href && <span className={styles.weightTrack} aria-hidden="true"><span style={{ width: `${Math.min(100, Math.max(0, weight))}%` }} /></span>}
                                </> : '—'}</td>
                                <td><HoldingQuoteEvidence row={row} recordsAvailable={records !== null} quoteStatus={quoteStatus} /></td>
                            </> : null}
                            {perRowSource ? <td>{sourceOf(row.holding)}</td> : null}
                        </tr>;
                    })}</tbody>
                </table>
            </div> : null}
            {!unpricedOnly && showCashAccounts ? <div className={styles.cashList}>
                <h3>Cash by account</h3>
                <ul>{snapshot.cashBalances.map((cash, index) => <li key={`${cash.accountLabel}:${cash.currency}:${index}`}>
                    <span>{cash.accountLabel} · {cash.currency}</span><b>{formatMoney(cash.balance, cash.currency)}</b>
                    {perRowSource ? <small>{sourceOf(cash)}</small> : null}
                </li>)}</ul>
            </div> : null}
        </> : null}
    </section>;
}

const editHolding: SaveHolding = (original, quantity, averageCost) => {
    const latest = loadPortfolioHoldingsSnapshot();
    const identity = portfolioHoldingIdentity(original);
    const holding = latest.snapshot?.holdings.find(row => portfolioHoldingIdentity(row) === identity);
    if (latest.status !== 'ready' || !holding || holding.quantity !== original.quantity || holding.averageCost !== original.averageCost
        || holding.importedAt !== original.importedAt || holding.currency !== original.currency || holding.provenanceLabel !== original.provenanceLabel) {
        throw new Error('This holding changed after you opened it. Reopen the position and try again.');
    }
    const edited = { ...holding, quantity: parsePortfolioFiniteNumber(quantity, 'Shares', { positive: true }),
        averageCost: parsePortfolioFiniteNumber(averageCost, 'Average cost') };
    if (edited.quantity === holding.quantity && edited.averageCost === holding.averageCost) return;
    if (latest.invalidPrevious) throw new Error('Import history could not be read. Check Import health before editing this position.');
    const { snapshot } = latest;
    // Correct the imported values in place. Only an actual import advances
    // the comparison window used to reconcile cash flows.
    savePortfolioHoldingsSnapshot({ ...snapshot,
        holdings: snapshot.holdings.map(row => row === holding ? edited : row),
    }, latest.previous);
};

function HoldingsByStock({ rows, recordsAvailable, quoteStatus, positionAction }: {
    readonly rows: readonly PortfolioReconciledHolding[];
    readonly recordsAvailable: boolean;
    readonly quoteStatus?: V9QuoteBatchStatus;
    readonly positionAction?: (row: PortfolioReconciledHolding) => ReactNode;
}) {
    const groups = groupPortfolioHoldingsByStock(rows);
    return <section className={styles.stockGroups} aria-label="Holdings by stock">
        {[...groups].map(([listing, positions]) => {
            const { currency } = positions[0].holding;
            const quantity = positions.reduce((sum, row) => sum + row.holding.quantity, 0);
            const missing = positions.filter(row => row.marketValue === null).length;
            const pricedValue = positions.reduce((sum, row) => sum + (row.marketValue ?? 0), 0);
            return <details key={listing}>
                <summary>
                    <strong>{listing}</strong>
                    <span>{quantity.toLocaleString('en', { maximumSignificantDigits: 16 })} {quantity === 1 ? 'share' : 'shares'}</span>
                    <span>{missing === positions.length ? 'Price unavailable' : `${formatMoney(pricedValue, currency)} priced value`}</span>
                    {missing > 0 && missing < positions.length && <span>{missing} unpriced</span>}
                </summary>
                <table>
                    <caption className={styles.visuallyHidden}>Accounts holding {listing}</caption>
                    <thead><tr><th scope="col">Account</th><th scope="col">Quantity</th><th scope="col">Priced value</th><th scope="col">Quote observation</th>
                        {positionAction && <th scope="col"><span className={styles.visuallyHidden}>Details</span></th>}</tr></thead>
                    <tbody>{positions.map(row => <tr key={row.holding.accountLabel}>
                        <th scope="row">{row.holding.accountLabel}</th>
                        <td>{row.holding.quantity}</td>
                        <td>{row.marketValue === null ? 'Price unavailable' : formatMoney(row.marketValue, currency)}</td>
                        <td><HoldingQuoteEvidence row={row} recordsAvailable={recordsAvailable} quoteStatus={quoteStatus} /></td>
                        {positionAction && <td>{positionAction(row)}</td>}
                    </tr>)}</tbody>
                </table>
            </details>;
        })}
    </section>;
}
