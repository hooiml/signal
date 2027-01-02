import { ActionIconButton } from '@/components/ActionIconButton';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ResearchEarningsTicketView } from '@/components/shared/ResearchEarningsTicket';
import { useResearchPhone } from '@/components/shared/use-research-phone';
import { researchInstrumentLabel, type ResearchInstrument } from '@/lib/research/instrument-classification';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { positionPlanPriceContext, entryGuardrailDistances } from '@/lib/research/financial-display';
import { researchPriceCurrency } from '@/lib/research/price-format';
import { ideaQuestions, researchIdeaEvidence, selectedResearchIdea } from '@/lib/research/v10-research-idea';
import type { ListingEarnings } from '@/lib/research/use-listing-earnings';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { V9ResearchEvidenceSummary } from './V9ResearchEvidenceSummary';
import { V9ResearchKeyMetrics } from './V9ResearchKeyMetrics';
import { ResearchLoadingStatus, ResearchSkeletonLine } from './V9ResearchLoading';
import { hasOverviewPriceLevels, V9ResearchPriceLadder } from './V9ResearchPriceLadder';
import { V9SinceReview } from './V9SinceReview';
import { V9BusinessQuality, V9ResearchProgress } from './V9ResearchDepth';
import { V9AnnualFinancialsCard, V9EntryGuardrailCard } from './V9ResearchOverviewCards';
import { fmtPrice } from './V9ResearchReview';
import { useV10 } from './v9-navigation';
import { V10IssuerMark } from './V10IssuerMark';
import { V10DataNotice } from './V10DataNotice';
import { V10ResearchChanges } from './V10ResearchChanges';
import { openIdeaQuestion } from './V10ResearchQuestions';
import { V10EarningsHistory } from './V10EarningsHistory';
import { V1082QuarterlyTrend } from './V1082QuarterlyTrend';
import { V10117Ringgit } from './V10117Ringgit';
import { V1063Quarterly } from './V1063Quarterly';
import type { V10ListingVisit } from './useV10ListingVisit';
import styles from './v9-workspace.module.css';
import researchStyles from './v9-research.module.css';
import ideaStyles from './v10-research-idea.module.css';

const fmtCompact = (value: number | null, currency?: string | null): string => {
    if (value === null || !Number.isFinite(value)) return 'Unavailable';
    const abs = Math.abs(value);
    const sign = value < 0 ? '−' : '';
    const prefix = currency ? `${currency} ` : '';
    if (abs >= 1e12) return `${sign}${prefix}${(abs / 1e12).toFixed(2)}T`;
    if (abs >= 1e9) return `${sign}${prefix}${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}${prefix}${(abs / 1e6).toFixed(1)}M`;
    return `${sign}${prefix}${abs.toFixed(2)}`;
};

export function V9SecurityHeading({
    symbol, market, snapshot, instrument, sourcesHref, watchlistHref, tourSave, earnings, loading, refreshError, onRefresh, researchActions, saved,
}: {
    readonly symbol: string;
    readonly market: ResearchMarket;
    readonly snapshot: ResearchSnapshot | null;
    readonly instrument: ResearchInstrument;
    readonly sourcesHref: string;
    readonly watchlistHref: string;
    readonly tourSave: ReactNode;
    readonly earnings: ListingEarnings | null;
    readonly loading: boolean;
    readonly refreshError: string;
    readonly onRefresh?: () => void;
    readonly researchActions?: ReactNode;
    readonly saved?: boolean;
}) {
    const v10 = useV10();
    const quote = snapshot?.quote;
    const equity = instrument === 'EQUITY';
    const dailyChange = quote?.dailyChangePercent;
    const cold = loading && !snapshot;
    const phone = useResearchPhone();
    const listingDetails = useRef<HTMLDetailsElement>(null);
    const facts = equity && snapshot ? [quote?.classification?.sector, snapshot.valuation.marketCap
        ? `Mkt Cap ${fmtCompact(snapshot.valuation.marketCap, quote?.currency)}` : null].filter(Boolean).join(' · ') : '';
    const refresh = onRefresh && <ActionIconButton icon="refresh" label={loading && snapshot ? 'Refreshing…' : 'Refresh snapshot'}
        className={researchStyles.snapshotRefresh} disabled={loading || !snapshot} busy={loading && !!snapshot} onClick={() => {
            if (listingDetails.current?.open) {
                listingDetails.current.open = false;
                listingDetails.current.querySelector('summary')?.focus({ preventScroll: true });
            }
            onRefresh();
        }} />;
    const detail = equity && snapshot && <div id={v10 ? undefined : 'v9-company-and-earnings'} className={researchStyles.companyDetail}>
        {(v10 || !phone) && facts && <p>{facts}</p>}
        {earnings && (v10 ? <a className={styles.textLink} href="#v9-company-and-earnings">{earnings.supported ? 'Earnings calendar' : 'Earnings and activity'}</a> : earnings.supported
            ? <ResearchEarningsTicketView symbol={snapshot.symbol} market={snapshot.market} earnings={earnings} />
            : <p data-testid="v9-earnings-coverage-note">Earnings · Unavailable for Malaysia listings (US calendar only)</p>)}
    </div>;

    if (v10) {
        const currency = researchPriceCurrency(quote?.currency);
        const observed = formatResearchTimestamp(quote?.observedAt);
        const percent = typeof dailyChange === 'number' && Number.isFinite(dailyChange)
            ? dailyChange.toLocaleString('en-US', { signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%'
            : null;
        const dailyMove = currency && quote?.price != null && Number.isFinite(quote.price) && quote.price > 0
            && typeof dailyChange === 'number' && Number.isFinite(dailyChange) && dailyChange > -100
            ? quote.price * dailyChange / (100 + dailyChange) : null;
        return <header className={researchStyles.v10Security}>
            <div className={researchStyles.v10Identity}>
                <span className={researchStyles.listingMark}><V10IssuerMark symbol={symbol} size={26} /></span>
                <div>
                    <h1>{quote?.name || symbol}</h1>
                    <p>{snapshot?.symbol ?? symbol} · {market === 'MY' ? 'Bursa Malaysia' : 'US'}{snapshot && ` · ${researchInstrumentLabel[instrument]}`}</p>
                </div>
            </div>
            <div className={researchStyles.v10Quote}>
                {cold ? <ResearchSkeletonLine className={researchStyles.skeletonQuote} /> : (
                    <span><strong>{quote?.price == null ? 'Unavailable' : quote.price.toLocaleString('en-US', {
                        minimumFractionDigits: 2, maximumFractionDigits: Math.abs(quote.price) < 1 ? 6 : 2,
                    })}</strong>{quote?.price != null && (currency ?? 'Currency not supplied')}</span>
                )}
                {percent && typeof dailyChange === 'number' && <span className={researchStyles.quoteChange} data-direction={dailyChange >= 0 ? 'up' : 'down'}>
                    {dailyMove !== null && Number.isFinite(dailyMove) && <span title="Estimated from the reported daily percentage">≈ {dailyMove.toLocaleString('en-US', {
                        signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: Math.abs(dailyMove) < 0.01 ? 6 : 2,
                    })} {currency}</span>}
                    <span>{percent}</span>
                </span>}
            </div>
            <div className={researchStyles.v10SecurityActions}>
                {saved && <span className={researchStyles.savedStock} role="img" aria-label="Saved to watchlist" title="Saved to watchlist">★</span>}
                <Link href={watchlistHref} className={researchStyles.watchlistShortcut} aria-label="Full watchlist" title="Full watchlist">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M3.5 6.5h6l2 2h9v10a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" /></svg>
                </Link>
                <details ref={listingDetails} className={researchStyles.listingDetails}>
                    <summary>Details</summary>
                    <div>
                        {snapshot && <p>Retrieved {formatResearchTimestamp(snapshot.fetchedAt)}</p>}
                        {detail}
                        <Link className={styles.textLink} href={sourcesHref}>Sources &amp; coverage</Link>
                        <Link className={styles.textLink} href={watchlistHref}>Full watchlist</Link>
                        {refresh}
                        {tourSave}
                    </div>
                </details>
                {cold ? <ResearchSkeletonLine className={researchStyles.pendingNote} /> : researchActions}
            </div>
            <div className={researchStyles.v10QuoteMeta}>
                {cold ? <>
                    <ResearchLoadingStatus>Loading {symbol} research…</ResearchLoadingStatus>
                    <ResearchSkeletonLine className={researchStyles.skeletonQuoteTime} />
                </> : (
                    <>
                        <span>{observed === 'Unavailable' ? 'Quote date unavailable' : observed}</span>
                        <Link href={sourcesHref}>{snapshot?.warnings.length ? 'Coverage warnings' : 'Sources & coverage'}</Link>
                    </>
                )}
            </div>
            {loading && snapshot && <ResearchLoadingStatus>Refreshing research. The previous snapshot is still shown.</ResearchLoadingStatus>}
            {refreshError && <V10DataNotice title="Could not refresh. Showing the previous snapshot."
                action="Retry refresh" onAction={onRefresh}>{refreshError}</V10DataNotice>}
        </header>;
    }

    return <header className={researchStyles.security}>
        <div className={researchStyles.identity}>
            <div className={researchStyles.listingRow}>
                <p className={researchStyles.listing}><span>{snapshot?.symbol ?? symbol}</span> {market === 'MY' ? 'Malaysia' : 'US'}
                    {snapshot && ` · ${researchInstrumentLabel[instrument]}`}
                </p>
                {phone && facts && <span>· {facts}</span>}
                {phone && refresh}
            </div>
            <h1>{cold ? <>
                <span className={researchStyles.loadingStatus}>{symbol}</span>
                <ResearchSkeletonLine className={researchStyles.skeletonTitle} />
            </> : quote?.name || symbol}</h1>
            {cold && <ResearchSkeletonLine className={researchStyles.skeletonIdentity} />}
            {!phone && detail}
        </div>
        {snapshot ? <div className={researchStyles.quote}>
            <div className={researchStyles.quoteValue}>
                <strong>{fmtPrice(snapshot.quote.price, snapshot.quote.currency)}</strong>
                {typeof dailyChange === 'number' && <span className={styles.toneBadge} data-tone={dailyChange >= 0 ? 'up' : 'down'}>
                    {dailyChange >= 0 ? '+' : ''}{dailyChange.toFixed(2)}% latest session
                </span>}
            </div>
            <div className={researchStyles.quoteTimes}>
                <span>Observed {formatResearchTimestamp(snapshot.quote.observedAt)}</span>
                <span>Retrieved {formatResearchTimestamp(snapshot.fetchedAt)}</span>
            </div>
        </div> : cold && <div className={researchStyles.quote} aria-hidden="true">
            <ResearchSkeletonLine className={researchStyles.skeletonQuote} />
            <ResearchSkeletonLine className={researchStyles.skeletonQuoteTime} />
            <ResearchSkeletonLine className={researchStyles.skeletonQuoteTime} />
        </div>}
        {phone && detail}
        <div className={researchStyles.securityActions}>
            {(snapshot || cold) && <Link className={styles.textLink} href={sourcesHref}>Sources &amp; coverage <span aria-hidden="true">↗</span></Link>}
            <Link className={styles.textLink} href={watchlistHref}>Full watchlist <span aria-hidden="true">↗</span></Link>
            {!phone && refresh}
            {tourSave}
        </div>
        {loading && snapshot && <ResearchLoadingStatus>Refreshing research. The previous snapshot is still shown.</ResearchLoadingStatus>}
        {refreshError && <p className={researchStyles.refreshNotice} role="alert">
            Could not refresh. Showing the previous snapshot. {refreshError}
        </p>}
    </header>;
}

function V10ResearchIdea({ snapshot, now, equity, panelHref }: {
    readonly snapshot: ResearchSnapshot;
    readonly now: number;
    readonly equity: boolean;
    readonly panelHref: (tab: 'sources' | 'financials' | 'technicals') => string;
}) {
    const idea = selectedResearchIdea(useSearchParams(), snapshot);
    if (!idea) return null;
    const { answer, period } = researchIdeaEvidence(idea, snapshot, now, equity);
    const price = idea === 'emerging';
    const anchor = idea === 'quality' ? 'v9-profit-title' : 'v10-reported-revenue';
    const href = price ? panelHref('technicals') : `${panelHref('financials')}#${anchor}`;
    return <section aria-labelledby="v10-idea-question" className={ideaStyles.idea}>
        <h2 id="v10-idea-question">{ideaQuestions[idea]}</h2>
        <p>{answer}</p>
        <p className={ideaStyles.period}>{period}</p>
        <div>
            {(price || equity) && <Link prefetch={false} href={href}>
                {price ? 'Chart & technicals' : idea === 'quality' ? 'Profit and free cash flow' : 'Reported financial history'}
            </Link>}
            <Link prefetch={false} href={panelHref('sources')}>Sources &amp; coverage</Link>
            {!price && equity && <button type="button" className={styles.ghostBtn} onClick={openIdeaQuestion}
                aria-controls="v10-research-questions">Draft an annual test</button>}
        </div>
    </section>;
}

export function V9ResearchOverview({
    snapshot, instrument, assessmentTime, earnings, ownerRecord, savedRecord, panelHref, chart, children, splitChart, workspace, reviewCue, reviewDetail, listingVisit,
    hasNoteDraft,
}: {
    readonly snapshot: ResearchSnapshot;
    readonly splitChart: ResearchSnapshot['chart'];
    readonly workspace: 'checking' | 'owner' | 'guest';
    readonly instrument: ResearchInstrument;
    readonly assessmentTime: number;
    readonly earnings: ListingEarnings;
    readonly listingVisit: V10ListingVisit;
    readonly ownerRecord: ResearchRecord | null;
    readonly savedRecord?: ResearchRecord | null;
    readonly hasNoteDraft: boolean;
    readonly panelHref: (tab: 'sources' | 'financials' | 'technicals' | 'valuation' | 'filings' | 'review') => string;
    readonly chart: ReactNode;
    readonly children: ReactNode;
    readonly reviewCue?: ReactNode;
    readonly reviewDetail?: ReactNode;
}) {
    const v10 = useV10();
    const equity = instrument === 'EQUITY';
    const position = positionPlanPriceContext(ownerRecord?.positionPlan, snapshot.quote, snapshot.technicals);
    const entry = position?.markers.find(marker => marker.id === 'entry')?.price ?? null;
    const entryGap = entryGuardrailDistances(entry, snapshot.quote.price, null, null, null).quoteToTargetPercent;
    const reviewHref = panelHref('review');
    const hasCalendar = equity && earnings.supported;
    const hasPriceLevels = hasOverviewPriceLevels(snapshot.technicals);
    const usEquity = equity && snapshot.market === 'US';
    const quarterHref = usEquity && (snapshot.quarterly?.current ? '#v10-latest-quarter'
        : snapshot.quarterlyTrend ? '#v10-quarterly-trend' : null);
    const hasAnnualFigures = equity && snapshot.fundamentals.history.some(row => row.annualRevenue !== null || row.freeCashFlow !== null);
    const backToSummary = <a className={researchStyles.summaryReturn} href="#v10-research-summary"><span aria-hidden="true">↑</span> Back to summary</a>;

    return <>
        {v10 && snapshot.market === 'US' && <V10ResearchIdea snapshot={snapshot} now={assessmentTime}
            equity={equity} panelHref={panelHref} />}
        <div className={`${researchStyles.overview} ${v10 ? researchStyles.v10Overview : ''}`}>
            <div className={researchStyles.assessmentColumn}>
                <V9ResearchEvidenceSummary
                    key={snapshot.fetchedAt}
                    snapshot={snapshot}
                    instrument={instrument}
                    now={assessmentTime}
                    earnings={earnings}
                    technicalsHref={panelHref('technicals')}
                    financialsHref={panelHref('financials')}
                    valuationHref={panelHref('valuation')}
                    sourcesHref={panelHref('sources')}
                    filingsHref={panelHref('filings')}
                    reviewCue={reviewCue}
                    overviewLinks={v10 && (hasPriceLevels || quarterHref || hasAnnualFigures) ? <nav className={researchStyles.overviewJumps} aria-label="Jump to research section">
                        {hasPriceLevels && <a href="#key-price-ladder">Price levels</a>}
                        {quarterHref && <a href={quarterHref}>Quarterly results</a>}
                        {hasAnnualFigures && <a href="#v10-annual-financials">Annual figures</a>}
                    </nav> : undefined}
                />
                {!v10 && <V9ResearchPriceLadder snapshot={snapshot} technicalsHref={panelHref('technicals')} />}
            </div>
            <section className={`${styles.card} ${researchStyles.chartPanel}`} aria-label="Security price and key metrics">
                <div className={researchStyles.chartContent}>
                    {!v10 && <div className={researchStyles.panelHeading}>
                        <h2>Share Price</h2>
                        <span>Daily prices</span>
                    </div>}
                    {chart}
                    {v10 && snapshot.market === 'MY' && <V10117Ringgit
                        key={`${snapshot.symbol}:${snapshot.fetchedAt}`} snapshot={snapshot} />}
                </div>
                {v10 && entryGap !== null && entry !== null && <a className={researchStyles.entrySummary} href="#v10-entry-guardrail">
                    <span><strong>{entryGap === 0 ? 'At target' : `${Math.abs(entryGap).toFixed(1)}% ${entryGap >= 0 ? 'above' : 'below'} target`}</strong>
                        <small>Current price vs entry</small></span>
                    <span><strong>{fmtPrice(entry, snapshot.quote.currency)}</strong><small>Saved entry target →</small></span>
                </a>}
                {!v10 && <V9ResearchKeyMetrics snapshot={snapshot} instrument={instrument} />}
            </section>
            {v10 && <>
                <V10ResearchChanges visit={listingVisit} snapshot={snapshot} assessmentTime={assessmentTime} technicalsHref={panelHref('technicals')}
                    financialsHref={`${panelHref('financials')}#v10-financial-evidence`} showAnnual={equity} showEarnings={equity && earnings.supported} />
                <V10PersonalResearch key={`${snapshot.market}:${snapshot.symbol}`} active={!!savedRecord || hasNoteDraft}>
                    {children}
                    <V10ResearchActivity hasCalendar={hasCalendar} earningsSupported={earnings.supported}
                        record={savedRecord ?? null} ownerRecord={ownerRecord} reviewHref={reviewHref} />
                    {workspace !== 'checking' && <V9ResearchProgress key={workspace} snapshot={snapshot} equity={equity} record={ownerRecord} />}
                    {ownerRecord && !ownerRecord.reviewHistory.length && <div id="v10-since-review" tabIndex={-1}>
                        <V9SinceReview record={ownerRecord} snapshot={snapshot} now={assessmentTime} equity={equity} splitChart={splitChart} />
                    </div>}
                </V10PersonalResearch>
                {hasCalendar && <section id="v9-company-and-earnings" className={`${styles.card} ${researchStyles.activity}`} tabIndex={-1}>
                    <h2>Earnings calendar</h2>
                    <ResearchEarningsTicketView symbol={snapshot.symbol} market={snapshot.market} earnings={earnings} />
                </section>}
                {equity && <V10EarningsHistory key={`${snapshot.market}:${snapshot.symbol}`}
                    snapshot={snapshot} earnings={earnings} assessmentTime={assessmentTime} />}
                <V9ResearchPriceLadder snapshot={snapshot} technicalsHref={panelHref('technicals')}
                    backToSummary={hasPriceLevels ? backToSummary : undefined} />
                {reviewDetail && <div id="v10-due-review">{reviewDetail}</div>}
                <div>
                    <V9ResearchKeyMetrics snapshot={snapshot} instrument={instrument} />
                </div>
            </>}
            {v10 && usEquity && <V1063Quarterly snapshot={snapshot} now={assessmentTime} fmtCompact={fmtCompact}
                backToSummary={quarterHref === '#v10-latest-quarter' ? backToSummary : undefined} />}
            {v10 && usEquity && <V1082QuarterlyTrend key={`${snapshot.symbol}:${snapshot.fetchedAt}`}
                symbol={snapshot.symbol} trend={snapshot.quarterlyTrend} backToSummary={snapshot.quarterlyTrend ? backToSummary : undefined} />}
            {equity && <V9AnnualFinancialsCard
                snapshot={snapshot}
                financialsHref={panelHref('financials')}
                fmtCompact={fmtCompact}
                backToSummary={v10 && hasAnnualFigures ? backToSummary : undefined}
            />}
            {(equity || (!v10 && workspace !== 'checking')) && <div className={v10 ? undefined : researchStyles.planning}>
                {equity && <V9BusinessQuality snapshot={snapshot} now={assessmentTime} chart={splitChart} />}
                {!v10 && workspace !== 'checking' && <V9ResearchProgress key={`${workspace}:${snapshot.market}:${snapshot.symbol}`}
                    snapshot={snapshot} equity={equity} record={ownerRecord} />}
            </div>}
            {ownerRecord && (!v10 || !!ownerRecord.reviewHistory.length) && (v10 ? <div id="v10-since-review">
                <V9SinceReview record={ownerRecord} snapshot={snapshot} now={assessmentTime} equity={equity} splitChart={splitChart} />
            </div> : <V9SinceReview record={ownerRecord} snapshot={snapshot} now={assessmentTime} equity={equity} splitChart={splitChart} />)}
            {v10 ? <div id="v10-entry-guardrail">
                <V9EntryGuardrailCard snapshot={snapshot} ownerRecord={ownerRecord} reviewHref={reviewHref} fmtPrice={fmtPrice} />
            </div> : <div className={researchStyles.planning}>
                <V9EntryGuardrailCard snapshot={snapshot} ownerRecord={ownerRecord} reviewHref={reviewHref} fmtPrice={fmtPrice} />
                {children}
            </div>}
        </div>
    </>;
}

const activityFilters = ['All', 'Events', 'Plan', 'Notes'] as const;

function V10PersonalResearch({ active, children }: { readonly active: boolean; readonly children: ReactNode }) {
    const disclosure = useRef<HTMLDetailsElement>(null);
    useEffect(() => {
        if (active && disclosure.current) disclosure.current.open = true;
    }, [active]);

    useEffect(() => {
        const reveal = () => {
            const target = document.getElementById(window.location.hash.slice(1));
            const details = disclosure.current;
            if (!details || !target || !details.contains(target) || target === details) return;
            details.open = true;
            if (!target.contains(document.activeElement)) target.focus({ preventScroll: true });
            target.scrollIntoView({ block: 'start' });
        };
        reveal();
        window.addEventListener('hashchange', reveal);
        return () => window.removeEventListener('hashchange', reveal);
    }, []);

    return <details ref={disclosure} id="v10-personal-research" className={`${styles.card} ${researchStyles.personalResearch}`}>
        <summary>Personal research</summary>
        <div>{children}</div>
    </details>;
}

function V10ResearchActivity({ hasCalendar, earningsSupported, record, ownerRecord, reviewHref }: {
    readonly hasCalendar: boolean;
    readonly earningsSupported: boolean;
    readonly record: ResearchRecord | null;
    readonly ownerRecord: ResearchRecord | null;
    readonly reviewHref: string;
}) {
    const [filter, setFilter] = useState<(typeof activityFilters)[number]>('All');
    const note = record?.notes.trim();
    const plan = ownerRecord?.positionPlan;
    const planPrice = plan?.plannedEntryPrice;
    const invalidation = plan?.invalidationPrice;
    const show = (category: typeof filter) => filter === 'All' || filter === category;
    return <section id={hasCalendar ? undefined : 'v9-company-and-earnings'} tabIndex={hasCalendar ? undefined : -1}
        className={`${styles.card} ${researchStyles.activity}`}>
        <div className={researchStyles.activityHead}>
            <h2>Activity</h2>
            <a href="#v10-my-research">All notes <span aria-hidden="true">→</span></a>
        </div>
        <div className={researchStyles.activityFilters} role="group" aria-label="Filter research activity">
            {activityFilters.map(item => <button type="button" key={item} aria-pressed={item === filter} onClick={() => setFilter(item)}>{item}</button>)}
        </div>
        {show('Events') && <div className={researchStyles.activityRow}>
            <h3>Quarterly earnings</h3>
            {hasCalendar ? <a href="#v9-company-and-earnings">Earnings calendar</a>
                : <p>{earningsSupported ? 'Earnings dates are available for verified equities.' : 'Earnings dates unavailable for Malaysia listings (US calendar only)'}</p>}
        </div>}
        {show('Plan') && <div className={researchStyles.activityRow}>
            <h3>Position plan</h3>
            {planPrice != null || invalidation != null ? <Link href={reviewHref}>
                {planPrice != null && `Entry ${fmtPrice(planPrice, plan?.currency)}`}{planPrice != null && invalidation != null && ' · '}
                {invalidation != null && `Invalidation ${fmtPrice(invalidation, plan?.currency)}`}
            </Link> : <p>No entry or invalidation price saved.</p>}
        </div>}
        {show('Notes') && <div className={researchStyles.activityRow}>
            <h3>{note ? 'Saved research note' : 'Research note'}</h3>
            {note ? <a href="#v10-my-research" className={researchStyles.activityExcerpt}>{note}</a> : <p>No research note saved.</p>}
        </div>}
    </section>;
}
