'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ResearchWatchlistItem } from '@/components/research/ResearchDashboardV2';
import { portfolioCurrenciesMatch } from '@/lib/portfolio/holding-quote';
import {
    calculateCurrencyPerformance,
    currencyPerformanceAdjustment,
    defaultCurrencyPerformanceSettings,
    type CurrencyPerformanceSettings,
} from '@/lib/research/currency-performance';
import {
    readCurrencyPerformanceSettings,
    writeCurrencyPerformanceSettings,
} from '@/lib/research/currency-performance-client';
import { researchListingKey } from '@/lib/research/listing-identity';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { getThemeV6, type ResearchThemeV6 } from './research-v6';

const tone = (value: number | null, positive: string, risk: string, muted: string) =>
    value === null ? muted : value >= 0 ? positive : risk;
const percent = (value: number | null) => value === null ? 'Unavailable' : `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;

export const CurrencyPerformanceV6 = ({ records, items, theme, onOpen, embedded = false }: {
    readonly records: readonly ResearchRecord[];
    readonly items: readonly ResearchWatchlistItem[];
    readonly theme: ResearchThemeV6;
    readonly onOpen: (symbol: string, market: ResearchMarket) => void;
    readonly embedded?: boolean;
}) => {
    const styles = getThemeV6(theme);
    const [settings, setSettings] = useState<CurrencyPerformanceSettings>(defaultCurrencyPerformanceSettings);
    const [savedStatus, setSavedStatus] = useState<string | null>(null);

    useEffect(() => {
        const timer = window.setTimeout(() => setSettings(readCurrencyPerformanceSettings()), 0);
        return () => window.clearTimeout(timer);
    }, []);

    const results = useMemo(() => {
        const itemByListing = new Map(items.map((item) => [researchListingKey(item.market, item.symbol), item]));
        const marketsBySymbol = new Map<string, Set<ResearchMarket>>();
        for (const { symbol, market } of records) {
            const markets = marketsBySymbol.get(symbol) ?? new Set<ResearchMarket>();
            markets.add(market);
            marketsBySymbol.set(symbol, markets);
        }
        return records.map((record) => {
            const { symbol, market } = record;
            const item = itemByListing.get(researchListingKey(market, symbol));
            const expectedCurrency = market === 'MY' ? 'MYR' : 'USD';
            const quoteCurrencyUnavailable = embedded && item?.price != null && !portfolioCurrenciesMatch(item.quoteCurrency, expectedCurrency);
            const price = quoteCurrencyUnavailable ? null : item?.price ?? null;
            const allowLegacyAdjustment = marketsBySymbol.get(symbol)?.size === 1;
            return { ...calculateCurrencyPerformance(record, price, settings, allowLegacyAdjustment), market, allowLegacyAdjustment, quoteCurrencyUnavailable };
        });
    }, [embedded, items, records, settings]);
    const available = results.filter((result) => result.available);

    const updateAdjustment = ({ symbol, market, allowLegacyAdjustment }: typeof results[number], key: 'dividendsPercent' | 'feesPercent', value: number) => setSettings((current) => {
        const previous = currencyPerformanceAdjustment(current.adjustments, symbol, market, allowLegacyAdjustment);
        return {
            ...current,
            adjustments: [
                { symbol, market, dividendsPercent: previous?.dividendsPercent ?? 0, feesPercent: previous?.feesPercent ?? 0, [key]: value },
                ...current.adjustments.filter((item) => item !== previous),
            ],
        };
    });
    const Heading = embedded ? 'h2' : 'h1';
    const RowHeading = embedded ? 'h3' : 'h2';

    return <section data-testid="currency-performance" aria-labelledby="currency-performance-title" className="min-w-0 flex-1">
        <div className="max-w-3xl">
            <p className={'text-xs font-semibold uppercase tracking-[0.1em] ' + styles.positive}>Base-currency decision context</p>
            <Heading id="currency-performance-title" className={'mt-1 text-xl font-bold ' + styles.textPrimary}>Multi-currency performance</Heading>
            <p className={'mt-2 text-sm leading-6 ' + styles.textSecondary}>Separate security-price return from FX contribution using your own entry and current USD/MYR assumptions. Signal does not fetch or silently substitute an exchange rate.</p>
        </div>

        <section className={'mt-5 rounded border p-4 ' + styles.panelUtility} aria-labelledby="currency-settings-title">
            <div className="flex flex-wrap items-end gap-3">
                <h2 id="currency-settings-title" className={'w-full text-sm font-bold ' + styles.textPrimary}>Performance assumptions</h2>
                <label className={'min-w-40 flex-1 text-xs font-semibold ' + styles.textMuted}>Base currency
                    <select value={settings.baseCurrency} onChange={(event) => setSettings((current) => ({ ...current, baseCurrency: event.target.value as 'MYR' | 'USD' }))} className={'mt-1 h-11 w-full rounded border px-3 text-sm ' + styles.panelSolid + ' ' + styles.textPrimary}>
                        <option value="MYR">MYR</option><option value="USD">USD</option>
                    </select>
                </label>
                <label className={'min-w-40 flex-1 text-xs font-semibold ' + styles.textMuted}>Entry USD/MYR
                    <input type="number" min="0.1" max="20" step="0.01" value={settings.entryUsdMyr} onChange={(event) => setSettings((current) => ({ ...current, entryUsdMyr: Math.min(20, Math.max(0.1, Number(event.target.value) || 0.1)) }))} className={'mt-1 h-11 w-full rounded border px-3 text-sm ' + styles.panelSolid + ' ' + styles.textPrimary} />
                </label>
                <label className={'min-w-40 flex-1 text-xs font-semibold ' + styles.textMuted}>Current USD/MYR
                    <input type="number" min="0.1" max="20" step="0.01" value={settings.currentUsdMyr} onChange={(event) => setSettings((current) => ({ ...current, currentUsdMyr: Math.min(20, Math.max(0.1, Number(event.target.value) || 0.1)) }))} className={'mt-1 h-11 w-full rounded border px-3 text-sm ' + styles.panelSolid + ' ' + styles.textPrimary} />
                </label>
                <button type="button" onClick={() => {
                    try {
                        setSettings(writeCurrencyPerformanceSettings(settings));
                        setSavedStatus('Currency assumptions saved in this browser.');
                    } catch {
                        setSavedStatus('Unable to save currency assumptions in this browser.');
                    }
                }} className="min-h-11 rounded bg-emerald-500 px-4 text-sm font-bold text-slate-950">Save assumptions</button>
            </div>
            {savedStatus ? <p role="status" className={'mt-2 text-xs ' + styles.textSecondary}>{savedStatus}</p> : null}
        </section>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[
                ['Records checked', results.length],
                ['Performance available', available.length],
                ['Needs inputs', results.length - available.length],
            ].map(([label, value]) => <div key={String(label)} className={'rounded border p-3 ' + styles.panelUtility}><p className={'text-xs ' + styles.textMuted}>{label}</p><p className={'mt-1 text-2xl font-bold ' + styles.textPrimary}>{value}</p></div>)}
        </div>

        {embedded && results.length === 0 && <p className={'mt-4 text-sm ' + styles.textMuted}>Save a stock in Research to check its currency impact.</p>}
        <ul className={'mt-4 divide-y border-y ' + styles.divider}>
            {results.map((result) => {
                return <li key={researchListingKey(result.market, result.symbol)} className="py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <RowHeading className={'text-sm font-bold ' + styles.textPrimary}>{result.symbol}{embedded ? ` · ${result.market}` : ''}</RowHeading>
                                <span className={'rounded border px-2 py-0.5 text-[10px] font-bold uppercase ' + styles.row}>{result.quoteCurrency} → {result.baseCurrency}</span>
                                {!result.available ? <span className={'rounded border px-2 py-0.5 text-[10px] font-bold uppercase ' + styles.risk}>Inputs required</span> : null}
                            </div>
                            {result.available ? <div className="mt-3 grid gap-3 sm:grid-cols-4">
                                {[
                                    ['Price return', result.priceReturnPercent],
                                    ['FX contribution', result.fxReturnPercent],
                                    ['After adjustments', result.totalReturnPercent],
                                    ['Vs saved benchmark', result.relativeToSavedBenchmarkPercent],
                                ].map(([label, value]) => <div key={String(label)}><p className={'text-[11px] ' + styles.textMuted}>{label}</p><p className={'mt-1 font-mono text-sm font-bold ' + tone(value as number | null, styles.positive, styles.risk, styles.textMuted)}>{percent(value as number | null)}</p></div>)}
                            </div> : result.costCurrencyMismatch ? <p className={'mt-2 text-xs leading-5 ' + styles.textMuted}>The saved position plan prices use a different currency from the {result.quoteCurrency} quote. Performance is withheld rather than converted.</p> : result.costCurrencyUnknown ? <p className={'mt-2 text-xs leading-5 ' + styles.textMuted}>Record the currency of your position plan prices in Research. Performance is withheld while the cost currency is unknown.</p> : result.quoteCurrencyUnavailable ? <p className={'mt-2 text-xs leading-5 ' + styles.textMuted}>This listing needs a current quote with verified {result.quoteCurrency} currency.</p> : <p className={'mt-2 text-xs leading-5 ' + styles.textMuted}>Save a positive average cost or planned entry price in Research and wait for a current quote. Missing inputs remain unavailable rather than being estimated.</p>}
                            <div className="mt-3 flex flex-wrap gap-3">
                                <label className={'text-[11px] font-semibold ' + styles.textMuted}>Dividends (% of entry value)
                                    <input type="number" min="0" max="100" step="0.1" value={result.dividendsPercent} onChange={(event) => updateAdjustment(result, 'dividendsPercent', Math.min(100, Math.max(0, Number(event.target.value) || 0)))} className={'mt-1 h-10 w-36 rounded border px-3 text-xs ' + styles.panelSolid + ' ' + styles.textPrimary} />
                                </label>
                                <label className={'text-[11px] font-semibold ' + styles.textMuted}>Fees (% of entry value)
                                    <input type="number" min="0" max="100" step="0.1" value={result.feesPercent} onChange={(event) => updateAdjustment(result, 'feesPercent', Math.min(100, Math.max(0, Number(event.target.value) || 0)))} className={'mt-1 h-10 w-36 rounded border px-3 text-xs ' + styles.panelSolid + ' ' + styles.textPrimary} />
                                </label>
                            </div>
                        </div>
                        <button type="button" onClick={() => onOpen(result.symbol, result.market)} className={'min-h-10 shrink-0 rounded border px-3 text-xs font-semibold ' + styles.row}>Open research</button>
                    </div>
                </li>;
            })}
        </ul>

        <p className={'mt-4 text-xs leading-5 ' + styles.textMuted}>After-adjustment return combines price and FX multiplicatively, then applies user-entered dividend and fee percentages. “Vs saved benchmark” uses the benchmark context stored with the review and may not share the same holding period; it is context, not performance attribution.</p>
    </section>;
};
