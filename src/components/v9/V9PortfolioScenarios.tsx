'use client';

import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ResearchWatchlistItem } from '@/components/research/ResearchDashboardV2';
import { PortfolioWhatIfSandboxV6 } from '@/components/v6/PortfolioWhatIfSandboxV6';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import { buildPortfolioActualSummary, reconcilePortfolioHoldings, type PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import {
    loadPortfolioHoldingsSnapshot,
    PORTFOLIO_HOLDINGS_CHANGE_EVENT,
    PORTFOLIO_HOLDINGS_STORAGE_KEY,
    type PortfolioHoldingsLoadResult,
} from '@/lib/portfolio/holdings-client';
import { researchFactorDirectionLabels, researchFactorTaxonomy } from '@/lib/research/factor-exposure';
import { researchFactorIds, type ResearchFactorAssumption, type ResearchFactorId, type ResearchRecord } from '@/lib/types/research';
import type { V9QuoteBatchState } from './useV9QuoteBatch';
import styles from './v9-workspace.module.css';
import portfolio from './v9-portfolio.module.css';
import { V9PortfolioLoading } from './V9PortfolioLoading';
import { V10Rebalance } from './V10Rebalance';
import { V10CombinedShocks } from './V10CombinedShocks';
import type { HoldingsResearchReadinessContext } from './V9HoldingsResearchReadiness';
import { useV10, V9Navigation } from './v9-navigation';
import portfolioV10 from './v10-portfolio.module.css';

const emptyRecords: readonly ResearchRecord[] = [];
const priceDrops = [10, 20] as const;

const formatMoney = (value: number, currency: string) =>
    new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 2 })
        .format(value === 0 ? 0 : value);

// Rows within a currency share a listing's quote and declaration across accounts.
function scenarioListings(rows: readonly PortfolioReconciledHolding[], factor: ResearchFactorId | undefined) {
    const listings = new Map<string, { name: string; tag?: ResearchFactorAssumption; value: number | null }>();
    for (const { holding, marketValue, researchRecord } of rows) {
        const name = `${holding.market} · ${holding.symbol}`;
        const listing = listings.get(name);
        if (listing) {
            if (listing.value !== null && marketValue !== null) listing.value += marketValue;
        } else {
            const tag = researchRecord?.factorAssumptions.assumptions.find(item => item.factor === factor);
            listings.set(name, { name, tag, value: marketValue });
        }
    }
    return [...listings.values()].sort((left, right) => left.name.localeCompare(right.name));
}

function listingBreakdown(listings: ReturnType<typeof scenarioListings>, currency: string) {
    if (!listings.length) return 'None';
    return <ul>{listings.map(({ name, value, tag }) =>
        <li key={name} className="mb-1">
            <strong>{name}</strong> · {value !== null ? formatMoney(value, currency) : 'Unpriced'}
            {tag && <small className="block">{researchFactorDirectionLabels[tag.direction]} · {tag.materiality} materiality · evidence {tag.evidenceDate}</small>}
        </li>
    )}</ul>;
}

function shareOfPriced(value: number, denominator: number) {
    if (denominator <= 0) return 'Share unavailable';
    const share = value / denominator;
    const label = share > 0 && share < 0.0001 ? '<0.01%' :
        new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 2 }).format(share);
    return `${label} of priced holdings`;
}

type StressGroup = {
    currency: string;
    knownMarketValue: number;
    positions: readonly PortfolioReconciledHolding[];
    missingMarketValues: number;
};

function V9FactorStressScenario({ groups, recordsAvailable, pricingStatus, pricingPending }: {
    readonly groups: readonly StressGroup[];
    readonly recordsAvailable: boolean;
    readonly pricingStatus: string;
    readonly pricingPending: boolean;
}) {
    const [selection, setSelection] = useState<ResearchFactorId | undefined>();
    const [shockDirection, setShockDirection] = useState<'falls' | 'rises'>('falls');
    const [declineInput, setDeclineInput] = useState('10');
    const factors = researchFactorIds.filter(id => groups.some(({ positions }) => positions.some(row =>
        row.researchRecord?.factorAssumptions.assumptions.some(tag => tag.factor === id))));
    const factor = selection && factors.includes(selection) ? selection : factors[0];
    const decline = declineInput === '' ? NaN : Number(declineInput);
    const validDecline = Number.isFinite(decline) && decline >= 0 && decline <= 100;
    const hitDirection = shockDirection === 'falls' ? 'benefits-when-rises' : 'harmed-when-rises';
    const fieldClass = 'mt-1 block min-h-10 w-full rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 text-[var(--ink)]';

    return (
        <section className={`${styles.card} ${portfolio.panel}`} data-tone="amber" aria-labelledby="factor-stress-title">
            <div className={styles.factorHead}>
                <div>
                    <h2 id="factor-stress-title">Factor stress test</h2>
                    <p>Apply the same hypothetical price decline to priced holdings tagged “{researchFactorDirectionLabels[hitDirection]}”. Mixed and opposite declarations contribute no offset.</p>
                </div>
            </div>
            {pricingStatus && !pricingPending && <p className={styles.factorEmpty} role="status">{pricingStatus}</p>}
            {factor ? (
                <div className="grid gap-3 text-sm sm:grid-cols-3">
                    <label>Declared factor
                        <select className={fieldClass} value={factor} onChange={event => setSelection(event.target.value as ResearchFactorId)}>
                            {factors.map(id => <option key={id} value={id}>{researchFactorTaxonomy[id].label}</option>)}
                        </select>
                    </label>
                    <label>Shock direction
                        <select className={fieldClass} value={shockDirection}
                            onChange={event => setShockDirection(event.target.value === 'rises' ? 'rises' : 'falls')}>
                            <option value="falls">Factor falls</option>
                            <option value="rises">Factor rises</option>
                        </select>
                    </label>
                    <label>Assumed price decline (%)
                        <input className={fieldClass} type="number" inputMode="decimal" min="0" max="100" step="any"
                            value={declineInput} onChange={event => setDeclineInput(event.target.value)}
                            aria-invalid={!validDecline} aria-describedby={validDecline ? undefined : 'decline-error'} />
                    </label>
                    {!validDecline && <p className="sm:col-span-3" id="decline-error" role="status">Enter a decline from 0% to 100%.</p>}
                </div>
            ) : recordsAvailable && (
                <p className={styles.factorEmpty}>{groups.length ? 'No factors declared for these holdings.' : 'No holdings in the accepted snapshot.'}</p>
            )}
            {pricingPending ? <V9PortfolioLoading message={pricingStatus} layout="cards" />
                : recordsAvailable && <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {groups.map(({ currency, positions, knownMarketValue, missingMarketValues }) => {
                    const listings = scenarioListings(positions, factor);
                    const priced = listings.filter(row => row.value !== null);
                    const included = priced.filter(row => row.tag?.direction === hitDirection);
                    const excluded = priced.filter(row => row.tag && row.tag.direction !== hitDirection && row.tag.direction !== 'mixed');
                    const mixed = listings.filter(row => row.tag?.direction === 'mixed');
                    const value = included.reduce((sum, row) => sum + (row.value ?? 0), 0);
                    const loss = value * decline / 100;
                    return (
                        <section key={currency} aria-label={`${currency} factor scenario`} className={portfolio.scenarioTile}>
                            <div className={styles.factorGroupHead}><h3>{currency}</h3>
                                <p>{positions.length - missingMarketValues} of {positions.length} positions priced · cash excluded</p>
                            </div>
                            <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-2 text-sm [&>dd]:wrap-anywhere [&>dd]:text-right">
                                <dt>Priced holdings</dt><dd>{priced.length ? formatMoney(knownMarketValue, currency) : 'Unavailable'}</dd>
                                {factor && <>
                                    <dt>Included value</dt><dd>{priced.length ? formatMoney(value, currency) : 'Unavailable'}
                                        <small className="block">{shareOfPriced(value, knownMarketValue)}</small></dd>
                                    <dt>Assumed decline</dt><dd>{validDecline ? `${decline}%` : 'Unavailable'}</dd>
                                    <dt>Illustrated loss</dt><dd className="font-semibold tabular-nums">{priced.length && validDecline
                                        ? <>{formatMoney(loss, currency)}<small className="block">{shareOfPriced(loss, knownMarketValue)}</small></>
                                        : 'Unavailable'}</dd>
                                </>}
                            </dl>
                            <details className="mt-3 text-sm"><summary>Holdings breakdown</summary>
                                <dl className="mt-2 space-y-1 [&>dt]:font-semibold">
                                    {factor && <>
                                        <dt>Included listings</dt><dd>{listingBreakdown(included, currency)}</dd>
                                        <dt>Excluded by direction</dt><dd>{listingBreakdown(excluded, currency)}</dd>
                                        <dt>Mixed · unmodeled</dt><dd>{listingBreakdown(mixed, currency)}</dd>
                                    </>}
                                    <dt>Unassessed holdings</dt><dd>{listingBreakdown(listings.filter(row => !row.tag), currency)}</dd>
                                    <dt>Missing prices</dt><dd>{listingBreakdown(listings.filter(row => row.value === null), currency)}</dd>
                                </dl>
                            </details>
                        </section>
                    );
                })}
            </div>}
        </section>
    );
}

export function V9PortfolioScenarios({ records, recordsStatus, items, quoteBatch, theme }: {
    readonly records: readonly ResearchRecord[] | null;
    readonly recordsStatus: HoldingsResearchReadinessContext['recordsStatus'];
    readonly items: readonly ResearchWatchlistItem[];
    readonly quoteBatch: V9QuoteBatchState;
    readonly theme: ResearchThemeV6;
}) {
    const requestedScenario = useSearchParams().get('scenario');
    const stressRequested = requestedScenario === 'factor-stress';
    const scenario = stressRequested ? 'factor-stress'
        : requestedScenario === 'price' || requestedScenario === 'rebalance' || requestedScenario === 'shocks' ? requestedScenario : 'trade';
    const v10 = useV10();
    const href = useContext(V9Navigation)!;
    const stressRef = useRef<HTMLDivElement>(null);
    const [holdingsState, setHoldingsState] = useState<PortfolioHoldingsLoadResult | null>(null);

    useEffect(() => {
        const refresh = () => setHoldingsState(loadPortfolioHoldingsSnapshot());
        const onStorage = (event: StorageEvent) => {
            if (event.key === PORTFOLIO_HOLDINGS_STORAGE_KEY || event.key === null) refresh();
        };
        const timer = window.setTimeout(refresh, 0);
        window.addEventListener(PORTFOLIO_HOLDINGS_CHANGE_EVENT, refresh);
        window.addEventListener('storage', onStorage);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener(PORTFOLIO_HOLDINGS_CHANGE_EVENT, refresh);
            window.removeEventListener('storage', onStorage);
        };
    }, []);

    useEffect(() => {
        if (!v10 && stressRequested && holdingsState) stressRef.current?.scrollIntoView({ block: 'start' });
    }, [v10, stressRequested, holdingsState]);

    const snapshot = holdingsState?.status === 'ready' ? holdingsState.snapshot : null;
    const savedRecords = records ?? emptyRecords;
    const quotes = quoteBatch.quotes;
    const holdings = useMemo(() => snapshot ? reconcilePortfolioHoldings(snapshot, savedRecords, quotes) : [],
        [snapshot, savedRecords, quotes]);
    const stressGroups = useMemo(() => {
        if (!snapshot) return [];
        return buildPortfolioActualSummary(snapshot, holdings)
            .flatMap((summary) => {
                const positions = holdings.filter((row) => row.holding.currency === summary.currency);
                return positions.length ? [{ ...summary, positions }] : [];
            });
    }, [snapshot, holdings]);

    const pricingPending = recordsStatus === 'loading' || (quoteBatch.status === 'loading' && quotes.size === 0);
    const pricingStatus = recordsStatus === 'loading' ? 'Loading saved research…' : records === null
        ? 'Saved research matches are currently unavailable.'
        : quoteBatch.status === 'loading' ? 'Loading live prices…'
            : quoteBatch.status === 'error' ? quoteBatch.error : '';

    const trade = <PortfolioWhatIfSandboxV6 records={savedRecords} recordsAvailable={records !== null} items={items} holdingsState={holdingsState} theme={theme} presentation="v9"
        loadingFallback={<V9PortfolioLoading message="Loading the accepted local holdings snapshot…" layout="form" />} />;
    const factor = (snapshot || stressRequested) && <div ref={stressRef} id="factor-stress" className="scroll-mt-20">
                {snapshot ? <V9FactorStressScenario groups={stressGroups} recordsAvailable={records !== null} pricingStatus={pricingStatus}
                    pricingPending={pricingPending && stressGroups.length > 0} />
                    : <section className={`${styles.card} ${portfolio.panel}`} data-tone="amber" aria-labelledby="factor-stress-title">
                        <h2 id="factor-stress-title">Factor stress test</h2>
                        {!holdingsState ? <V9PortfolioLoading message="Loading holdings…" layout="form" />
                            : <p role="status">{holdingsState.status === 'empty'
                                ? 'Import a holdings snapshot to run the factor stress test.' : 'message' in holdingsState ? holdingsState.message : 'Holdings unavailable.'}</p>}
                    </section>}
            </div>;
    const prices = snapshot && (
                <section className={`${styles.card} ${portfolio.panel}`} data-tone="amber" aria-labelledby="v9-portfolio-stress-title" data-testid="v9-portfolio-stress">
                    <div className={styles.sectionHead}>
                        <div>
                            <h2 id="v9-portfolio-stress-title">Portfolio stress scenarios</h2>
                            <p>Illustrative price drops on priced holdings. Each currency is shown separately and cash is excluded.</p>
                        </div>
                    </div>
                    {pricingStatus && !(pricingPending && stressGroups.length > 0) && <p className={styles.factorEmpty} role="status">{pricingStatus}</p>}
                    {stressGroups.length === 0 ? (
                        <p className={styles.factorEmpty}>The accepted snapshot contains no holdings to stress.</p>
                    ) : pricingPending ? <V9PortfolioLoading message={pricingStatus} layout="cards" /> : (
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            {stressGroups.map(({ currency, positions: { length: count }, missingMarketValues, knownMarketValue }) => {
                                const priced = count - missingMarketValues;
                                return (
                                    <section key={currency} aria-labelledby={`v9-portfolio-stress-${currency}`} className={portfolio.scenarioTile}>
                                        <div className={styles.factorGroupHead}>
                                            <h3 id={`v9-portfolio-stress-${currency}`}>{currency}</h3>
                                            <p>{priced} of {count} holdings priced · {missingMarketValues} missing</p>
                                        </div>
                                        <dl className="mt-3 space-y-2 text-sm">
                                            <div className={portfolio.stressReadout}>
                                                <dt>Priced value</dt>
                                                <dd className="font-mono font-semibold tabular-nums">{priced ? formatMoney(knownMarketValue, currency) : 'Unavailable'}</dd>
                                            </div>
                                            {priceDrops.map((drop) => (
                                                <div key={drop} className={portfolio.stressReadout} data-impact={priced ? '' : undefined}>
                                                    <dt>−{drop}% price impact</dt>
                                                    <dd className="font-mono font-semibold tabular-nums">
                                                        {priced ? formatMoney(Number((-knownMarketValue * drop / 100).toFixed(2)), currency) : 'Unavailable'}
                                                    </dd>
                                                    {priced > 0 && <div className={portfolio.stressBar} aria-hidden="true"><span style={{ width: `${drop}%` }} /></div>}
                                                </div>
                                            ))}
                                        </dl>
                                    </section>
                                );
                            })}
                        </div>
                    )}
                </section>
            );

    if (v10) return <>
        <nav className={`${portfolioV10.nav} ${portfolioV10.subnav} flex-wrap max-sm:grid! max-sm:grid-cols-2!`} aria-label="What-if views">
            {([['price', 'Price scenario'], ['shocks', 'Combined shocks'], ['trade', 'Trade preview'], ['factor-stress', 'Factor stress'], ['rebalance', 'Rebalance']] as const).map(([id, label]) =>
                <Link className={styles.segLink} key={id} href={href('portfolio', { tab: 'what-if', scenario: id })}
                    aria-current={scenario === id ? 'page' : undefined} scroll={false}>{label}</Link>
            )}
        </nav>
        {scenario === 'shocks' && <V10CombinedShocks key={snapshot?.updatedAt} state={holdingsState} holdings={holdings}
            quotes={quotes} pricingStatus={pricingStatus} pricingPending={pricingPending} />}
        {scenario === 'rebalance' && <V10Rebalance key={snapshot?.updatedAt} state={holdingsState} holdings={holdings}
            pricingStatus={pricingStatus} pricingPending={pricingPending} />}
        <div className={portfolio.sandbox} hidden={scenario !== 'trade'}>{trade}</div>
        <div hidden={scenario !== 'factor-stress'}>{factor}</div>
        {scenario === 'price' && (prices ?? <section className={`${styles.card} ${portfolio.panel}`} aria-labelledby="v9-portfolio-stress-title">
            <h2 id="v9-portfolio-stress-title">Portfolio stress scenarios</h2>
            {!holdingsState ? <V9PortfolioLoading message="Loading holdings…" layout="cards" />
                : <p role="status">{'message' in holdingsState ? holdingsState.message : 'Import a holdings snapshot to run price scenarios.'}</p>}
        </section>)}
    </>;

    return <div className={`grid min-w-0 gap-[18px] [&>section]:mt-0 ${portfolio.sandbox}`}>{trade}{factor}{prices}</div>;
}
