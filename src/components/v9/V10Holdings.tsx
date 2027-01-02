import { useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { portfolioHoldingIdentity, type PortfolioActualCurrencySummary, type PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import { portfolioResearchReadiness } from '@/lib/portfolio/research-readiness';
import type { PortfolioCurrency, PortfolioHoldingsSnapshot, PortfolioImportedCash } from '@/lib/types/portfolio-holdings';
import type { ResearchMarket } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import type { V9Href } from './v9-navigation';
import type { V9QuoteBatchStatus } from './useV9QuoteBatch';
import type { HoldingsResearchReadinessContext } from './V9HoldingsResearchReadiness';
import { V10IssuerMark } from './V10IssuerMark';
import { V10AccountValuation } from './V10AccountValuation';
import { V10DatedPerformance } from './V10DatedPerformance';
import { V10PortfolioExposure } from './V10PortfolioExposure';
import { V10PortfolioReplay } from './V10PortfolioReplay';
import { V10HoldingDetails, type HoldingDetailsMode, type MatchHolding, type SaveHolding } from './V10HoldingDetails';
import styles from './v10-portfolio.module.css';

const amount = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const shares = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 16 });
const share = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const signed = (value: number) => (value < 0 ? '−' : '+') + amount.format(Math.abs(value));
const tone = (value: number) => value < 0 ? 'down' : 'up';
const currencyValue = (currency: string, value: number) => currency + ' ' + amount.format(value);

function CurrencyCard({ summary, rows, recordsStatus, quoteStatus, hasCash, onMatchQuote, onRetryQuotes }: {
    readonly hasCash: boolean;
    readonly summary: PortfolioActualCurrencySummary;
    readonly rows: readonly PortfolioReconciledHolding[];
    readonly recordsStatus?: HoldingsResearchReadinessContext['recordsStatus'];
    readonly quoteStatus?: V9QuoteBatchStatus;
    readonly onMatchQuote?: (row: PortfolioReconciledHolding) => void;
    readonly onRetryQuotes?: () => void;
}) {
    const { currency, knownMarketValue: value, cashBalance, missingMarketValues } = summary;

    const heading = useRef<HTMLHeadingElement>(null);
    const priced = rows.filter(row => row.marketValue !== null);
    const cost = priced.reduce((total, row) => total + row.costBasis, 0);
    const gain = value - cost;
    const unmatched = recordsStatus === 'ready' ? rows.filter(row => row.unpricedReason === 'unmatched-listing') : [];
    const firstUnmatched = unmatched[0];
    const needsQuote = rows.some(row => row.unpricedReason === 'missing-quote');
    const checking = recordsStatus === 'loading' || (needsQuote && quoteStatus === 'loading');
    const quoteFailed = needsQuote && quoteStatus === 'error';
    const watchlistFailed = recordsStatus === 'error';
    const weights = new Map<string, { symbol: string; value: number }>();
    for (const { holding, marketValue } of priced) {
        const key = holding.market + ':' + holding.symbol;
        weights.set(key, { symbol: holding.symbol, value: (weights.get(key)?.value ?? 0) + (marketValue ?? 0) });
    }
    const allocations = [...weights.entries()];
    return <section className={styles.book} data-testid={'holdings-currency-' + currency}>
        <header>
            <h2 ref={heading} tabIndex={-1}>{currency}</h2>
            <span>{rows.length === 0 ? 'Cash only' : checking ? 'Checking prices…' : priced.length + ' of ' + rows.length + ' priced'}</span>
        </header>
        <strong className={styles.value}>{priced.length ? currencyValue(currency, value) : currency + ' —'}</strong>
        <div className={styles.gain}>{priced.length ? <>
            <b data-tone={tone(gain)}>{signed(gain)}{cost > 0 && ' (' + signed(gain * 100 / cost) + '%)'}</b> <span>unrealized</span>
        </> : <span>{rows.length ? 'Cost ' + currencyValue(currency, summary.costBasis) : 'No positions'}</span>}</div>
        {value > 0 && <div className={styles.allocation}>
            <span>Share of priced value</span>
            <div className={styles.allocationBar} aria-hidden="true">{allocations.map(([key, allocation]) =>
                <i key={key} style={{ flexGrow: allocation.value }} />)}</div>
            <ul>{allocations.map(([key, allocation]) => <li key={key}>{allocation.symbol} {share.format(allocation.value / value)}</li>)}
                {missingMarketValues > 0 && <li className={styles.unpriced}>{missingMarketValues} unpriced</li>}
            </ul>
        </div>}
        {rows.length > 0 && (watchlistFailed || quoteFailed || firstUnmatched) && <div className={styles.pricingIssues}>
            {watchlistFailed && <p>Watchlist could not be loaded for pricing.</p>}
            {quoteFailed && <div>
                <p>Quote request failed.</p>
                {onRetryQuotes && <button type="button" className={styles.openUnpriced} onClick={() => {
                    heading.current?.focus({ preventScroll: true });
                    onRetryQuotes();
                }}>Retry quotes</button>}
            </div>}
            {firstUnmatched && <div>
                <p>{unmatched.length === 1 ? `${firstUnmatched.holding.symbol} needs a Watchlist match for quotes.`
                    : `${unmatched.length} holdings need a Watchlist match for quotes.`}</p>
                {onMatchQuote && <button type="button" className={styles.openUnpriced} aria-haspopup="dialog"
                    onClick={() => onMatchQuote(firstUnmatched)}>Match {firstUnmatched.holding.symbol} for pricing</button>}
            </div>}
        </div>}
        <div className={styles.cash}><span>Cash</span><b>{hasCash ? currencyValue(currency, cashBalance) : 'Not recorded'}</b></div>
    </section>;
}

function AccountBreakdown({ rows, cashBalances }: {
    readonly rows: readonly PortfolioReconciledHolding[];
    readonly cashBalances: readonly PortfolioImportedCash[];
}) {
    const accounts = new Map<string, { label: string; currency: PortfolioCurrency; priced: number; unpriced: number; value: number; cash: number | null }>();
    const accountFor = ({ accountLabel, currency }: { accountLabel: string; currency: PortfolioCurrency }) => {
        const key = `${currency}:${accountLabel.trim().toLocaleLowerCase('en')}`;
        let account = accounts.get(key);
        if (!account) {
            account = { label: accountLabel, currency, priced: 0, unpriced: 0, value: 0, cash: null };
            accounts.set(key, account);
        }
        return account;
    };
    for (const row of rows) {
        const account = accountFor(row.holding);
        if (row.marketValue === null) account.unpriced++;
        else { account.priced++; account.value += row.marketValue; }
    }
    for (const cash of cashBalances) {
        const account = accountFor(cash);
        account.cash = (account.cash ?? 0) + cash.balance;
    }
    return <section className={styles.accounts} aria-labelledby="v10-portfolio-accounts">
        <h2 id="v10-portfolio-accounts">Accounts</h2>
        <ul>{[...accounts].map(([key, account]) => <li key={key}>
            <strong>{account.label} <small>{account.currency}</small></strong>
            <span>{account.priced ? currencyValue(account.currency, account.value) + ' priced' : 'No priced positions'}
                {account.unpriced > 0 && ` · ${account.unpriced} unpriced`}</span>
            <span>{account.cash === null ? 'Cash not recorded' : `Cash ${currencyValue(account.currency, account.cash)}`}</span>
        </li>)}</ul>
    </section>;
}

export function V10Holdings({ rows, summaries, snapshot, readiness, guestBookmarks, quotes, quoteStatus, unpricedOnly, href, onOpen,
    onEdit, onMatch, onRetryQuotes, evidence, children, byStock }: {
    readonly rows: readonly PortfolioReconciledHolding[];
    readonly summaries: readonly PortfolioActualCurrencySummary[];
    readonly snapshot: PortfolioHoldingsSnapshot;
    readonly readiness?: HoldingsResearchReadinessContext;
    readonly guestBookmarks: boolean;
    readonly quotes?: ReadonlyMap<string, ResearchSnapshot['quote']>;
    readonly quoteStatus?: V9QuoteBatchStatus;
    readonly unpricedOnly: boolean;
    readonly href: V9Href;
    readonly onOpen: (symbol: string, market: ResearchMarket) => void;
    readonly onEdit?: SaveHolding;
    readonly onMatch?: MatchHolding;
    readonly onRetryQuotes?: () => void;
    readonly evidence: (row: PortfolioReconciledHolding) => ReactNode;
    readonly children: ReactNode;
    readonly byStock: (positions: readonly PortfolioReconciledHolding[], positionAction: (row: PortfolioReconciledHolding) => ReactNode) => ReactNode;
}) {
    const { cashBalances } = snapshot;
    const [currency, setCurrency] = useState<PortfolioCurrency | 'all'>('all');
    const [grouped, setGrouped] = useState(false);
    const [position, setPosition] = useState<{ row: PortfolioReconciledHolding; mode: HoldingDetailsMode } | null>(null);
    const [message, setMessage] = useState('');
    const details = useRef<HTMLDialogElement>(null);
    const openPosition = (row: PortfolioReconciledHolding, mode: HoldingDetailsMode) => {
        setMessage('');
        setPosition({ row, mode });
    };
    const positionAction = (row: PortfolioReconciledHolding) => <div className={styles.positionActions}>
        {onEdit && <button type="button" className={`${styles.positionDetails} ${styles.quickEdit}`} aria-haspopup="dialog"
            aria-label={`Edit ${row.holding.symbol} in ${row.holding.accountLabel}`} title="Edit holding" onClick={() => openPosition(row, 'edit')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16-1 5 5-1L20 8l-4-4zm9-9 4 4" /></svg>
        </button>}
        <button type="button" className={styles.positionDetails}
        aria-haspopup="dialog" aria-label={`Position details for ${row.holding.symbol} ${row.holding.accountLabel}`}
        title="Position details" onClick={() => openPosition(row, 'details')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8v.1" /></svg>
        </button>
    </div>;
    const missing = rows.filter(row => row.marketValue === null);
    const pending = readiness?.recordsStatus === 'loading' || quoteStatus === 'loading';
    const failed = readiness?.recordsStatus === 'error' || quoteStatus === 'error';
    const shown = (unpricedOnly ? pending ? [] : missing : rows).filter(row => currency === 'all' || currency === row.holding.currency);
    const coverage = readiness && !guestBookmarks && !pending && !failed ? portfolioResearchReadiness(rows, readiness.utcDay) : [];
    const missingSymbols = [...new Set(missing.map(({ holding }) => holding.symbol))];
    const manageHref = href('portfolio', { tab: 'manage' }) + (onEdit ? '#portfolio-import-title' : '');

    return <section className={styles.holdings} aria-labelledby="research-holdings-title">
        {!unpricedOnly && <div className={`${styles.overview}${summaries.length === 1 ? ` ${styles.singleCurrency}` : ''}`}>
            {summaries.map(summary => <CurrencyCard key={summary.currency} summary={summary}
                hasCash={cashBalances.some(balance => balance.currency === summary.currency)}
                rows={rows.filter(row => row.holding.currency === summary.currency)} recordsStatus={readiness?.recordsStatus}
                quoteStatus={quoteStatus} onRetryQuotes={onRetryQuotes}
                onMatchQuote={onMatch ? row => openPosition(row, 'match') : undefined} />)}
            <section className={styles.freshness} aria-labelledby="portfolio-freshness-title">
                <header><h2 id="portfolio-freshness-title">Review freshness</h2>
                    <a href="#portfolio-holdings-evidence" aria-label="Open portfolio evidence">›</a>
                </header>
                {guestBookmarks ? <p>Guest Watchlist bookmarks have no review schedule or review history.</p> : <>
                    <p>Share of priced value reviewed and current</p>
                    <div className={styles.freshnessGrid}>
                        {coverage.map(({ currency: code, current, pricedValue }) => {
                            const ratio = pricedValue > 0 ? current / pricedValue : null;
                            return <div className={styles.freshnessCurrency} key={code}>
                                <div><b>{code}</b><strong>{ratio === null ? 'Unavailable' : share.format(ratio)}</strong></div>
                                <div className={styles.track} aria-hidden="true">{ratio !== null && <span style={{ width: ratio * 100 + '%' }} />}</div>
                            </div>;
                        })}
                    </div>
                    {!coverage.length && <p>{pending ? 'Checking review coverage…' : failed ? 'Review coverage unavailable' : 'No priced holdings'}</p>}
                </>}
            </section>
        </div>}
        {!unpricedOnly && <V10AccountValuation key={snapshot.updatedAt} rows={rows} snapshot={snapshot} pending={pending} failed={failed} />}
        {!unpricedOnly && <AccountBreakdown rows={rows} cashBalances={cashBalances} />}
        {missing.length > 0 && !pending && !unpricedOnly && <div className={styles.gapNote}>
            <span aria-hidden="true">ⓘ</span>
            <div><strong>{missing.length} unpriced{missingSymbols.length <= 3 ? ' · ' + missingSymbols.join(', ') : ''}</strong>
                <span>Excluded from value and returns.</span></div>
            <Link href={href('portfolio', { holdingsFilter: 'unpriced' })}>Check gaps <span aria-hidden="true">›</span></Link>
        </div>}
        <section className={styles.tableCard}>
            <header>
                <h2 id="research-holdings-title">{unpricedOnly ? 'Unpriced holdings' : 'Holdings'} <span>{shown.length}</span></h2>
                {unpricedOnly ? <Link href={href('portfolio')}>Show all holdings</Link> : summaries.length > 1 &&
                    <div className={styles.currencies} aria-label="Filter holdings by currency" role="group">
                        <button type="button" aria-pressed={currency === 'all'} onClick={() => setCurrency('all')}>All</button>
                        {summaries.map(({ currency: code }) => <button type="button" key={code} aria-pressed={currency === code}
                            onClick={() => setCurrency(code)}>{code}</button>)}
                    </div>}
            </header>
            {message && <p className={styles.tableEmpty} role="status">{message}</p>}
            {!shown.length && <p className={styles.tableEmpty} role="status">{unpricedOnly
                ? pending ? 'Checking which holdings are unpriced…' : 'No unpriced positions in this snapshot.'
                : 'No positions in this view.'}</p>}
            {shown.length > 0 && (grouped ? <div className={styles.grouped}>{byStock(shown, positionAction)}</div> :
                <table aria-label={unpricedOnly ? 'Unpriced holdings' : 'Imported holdings'}>
                    <thead><tr><th scope="col">Stock</th><th scope="col">Shares</th><th scope="col">Last price</th>
                        <th scope="col">Value / Gain</th><th scope="col"><span className={styles.visuallyHidden}>Details</span></th></tr></thead>
                    <tbody>{shown.map(row => {
                        const { holding, researchRecord, marketValue, currentPrice } = row;
                        const { symbol, market, currency: code, quantity, averageCost, accountLabel } = holding;
                        const gain = marketValue !== null ? marketValue - row.costBasis : null;
                        const move = currentPrice === null ? undefined : quotes?.get(market + ':' + symbol)?.dailyChangePercent;
                        const priceStatus = readiness?.recordsStatus === 'error' ? 'Watchlist unavailable'
                            : readiness?.recordsStatus === 'loading' || (quoteStatus === 'loading' && row.researchRecord) ? 'Checking…'
                                : quoteStatus === 'error' && row.unpricedReason === 'missing-quote' ? 'Quote request failed' : 'Unpriced';
                        const detailsId = portfolioHoldingIdentity(holding);
                        return <tr key={detailsId}>
                            <th scope="row">
                                <button type="button" className={styles.listing} onClick={() => onOpen(symbol, market)}>
                                    <V10IssuerMark symbol={symbol} size={34} />
                                    <span><b>{symbol}</b><small className={styles.company}>{researchRecord?.companyName || market}</small>
                                        <small className={styles.accountLabel}>{accountLabel}</small>
                                        <small className={styles.mobileShares}>{shares.format(quantity)} {quantity === 1 ? 'share' : 'shares'}</small></span>
                                </button>
                            </th>
                            <td><strong>{shares.format(quantity)}</strong><small>Avg {amount.format(averageCost)}</small></td>
                            <td>{currentPrice === null ? <span className={styles.unpriced}>{priceStatus}</span> : <>
                                <strong>{amount.format(currentPrice)}</strong>
                                {typeof move === 'number' && Number.isFinite(move) && <small data-tone={tone(move)}>{signed(move)}%</small>}
                            </>}</td>
                            <td>{marketValue !== null && gain !== null ? <>
                                <strong>{currencyValue(code, marketValue)}</strong>
                                <small data-tone={tone(gain)}>{signed(gain)}{row.costBasis > 0 && ' · ' + signed(gain * 100 / row.costBasis) + '%'}</small>
                            </> : row.unpricedReason === 'unmatched-listing' && onMatch && !pending
                                ? <button type="button" className={styles.openUnpriced} aria-haspopup="dialog"
                                    onClick={() => openPosition(row, 'match')}>Match quote</button>
                                : <span className={styles.unpriced}>{priceStatus}</span>}</td>
                            <td>{positionAction(row)}</td>
                        </tr>;
                    })}</tbody>
                </table>)}
            <footer><Link href={manageHref}>{onEdit ? 'Import or update holdings' : 'Manage portfolio'}</Link>
                {shown.length > 0 && <button type="button" aria-pressed={grouped} onClick={() => setGrouped(!grouped)}>{grouped ? 'Show positions by account' : 'Group by stock'}</button>}
            </footer>
        </section>
        {!unpricedOnly && shown.length > 0 && readiness && <V10PortfolioExposure rows={shown} quotes={quotes}
            snapshot={snapshot} today={readiness.utcDay} pending={pending} />}
        {!unpricedOnly && shown.length > 0 && readiness && !pending && !failed &&
            <V10PortfolioReplay rows={shown} today={readiness.utcDay} href={href} />}
        {position && <V10HoldingDetails dialog={details} row={position.row} initialMode={position.mode}
            evidence={evidence(position.row)} onSave={onEdit} onMatch={onMatch} onClose={() => setPosition(null)}
            onDone={text => { setMessage(text); details.current?.close(); }} onOpen={() => {
                details.current?.close();
                onOpen(position.row.holding.symbol, position.row.holding.market);
            }} />}
        {!unpricedOnly && <V10DatedPerformance />}
        <section id="portfolio-holdings-evidence" className={styles.evidence} aria-labelledby="portfolio-holdings-evidence-title">
            <h2 id="portfolio-holdings-evidence-title">Portfolio evidence</h2>
            {children}
        </section>
    </section>;
}
