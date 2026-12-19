import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import type { ResearchEvidence, ResearchFactorAssumptionSet, ResearchRecord, ResearchReviewSnapshot } from '../types/research';
import type { ResearchSnapshot } from '../types/research-snapshot';
import { coversSplitPeriod } from './chart-provenance';
import { isAnnualShareSpan } from './metric-provenance';
import { financialChanges } from './financial-changes';
import { researchPriceCurrency } from './price-format';
import { researchEvidenceCutoff } from './retrieval-time';
import { resolveReviewChartAnchor } from './review-chart-anchor';
import { evaluateResearchStructuredTriggers, structuredTriggerDefinition } from './structured-triggers';
import { toYahooSymbol } from './yahoo-research';

const day = (time: number) => new Date(time).toISOString().slice(0, 10);
const positive = (value: number | null): value is number => value !== null && Number.isFinite(value) && value > 0;

function comparePrice(review: ResearchReviewSnapshot, snapshot: ResearchSnapshot, now: number) {
    const { quote, chart } = snapshot;
    const { observedPrice, observedCurrency } = review.decisionJournal;
    const unavailable = (reason: string) => ({ change: null, reason });
    if (!positive(observedPrice)) return unavailable('No usable price recorded at review.');
    if (!positive(quote.price)) return unavailable('Quote unavailable.');
    const currency = researchPriceCurrency(observedCurrency);
    if (!currency || !researchPriceCurrency(quote.currency)) return unavailable('Currency unavailable.');
    if (currency !== quote.currency) return unavailable('Different currencies.');
    const observed = marketClockTime(quote.observedAt);
    const cutoff = researchEvidenceCutoff(snapshot.fetchedAt, now);
    const reviewed = marketClockTime(review.reviewedAt);
    if (!cutoff || !(observed <= Date.parse(cutoff))) return unavailable('Quote or retrieval time unverified.');
    if (observed <= reviewed) return unavailable('No quote observed after the review.');
    const start = day(reviewed), end = day(observed);
    const splits = chart.provenance?.splits;
    const split = Array.isArray(splits?.dates) && splits.dates.find(date => parseMarketReportDate(date) && date >= start && date <= end);
    if (split) return unavailable(`Split reported ${split}. Prices may use different share counts.`);
    if (!coversSplitPeriod(splits?.dates, splits?.coverage, start, end))
        return unavailable('Split coverage incomplete.');
    if (chart.provenance?.currency !== currency) return unavailable('Chart currency differs or is unknown.');
    const change = (quote.price / observedPrice - 1) * 100;
    // Retain the dated historical change, even when a fresh rule check is unavailable.
    const ageDays = (Date.parse(day(now)) - Date.parse(end)) / 86_400_000;
    return Number.isFinite(change)
        ? { change, reason: ageDays > 4 ? `Stale quote · ${ageDays} days old` : null }
        : unavailable('Price change unavailable.');
}

// Accepted facts are display strings. Compare only known annual percentages at the
// saved precision. Compact monetary values and undated technicals are context only.
function compareFact(fact: ResearchEvidence, acceptedAt: string, snapshot: ResearchSnapshot, equity: boolean, now: number) {
    const { fundamentals } = snapshot;
    const unavailable = (reason: string) => ({ current: null, change: null, reason });
    const growth = fact.id === 'revenue-growth';
    if (!growth && fact.id !== 'operating-margin') return unavailable(fact.reportingPeriod
        ? 'Saved value only · No comparable measure.' : 'Saved value only · Observation date missing.');
    if (!equity || !fundamentals.source) return unavailable('Company financials unavailable.');
    const url = fundamentals.source === 'SEC EDGAR'
        ? `https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(snapshot.symbol)}`
        : `https://finance.yahoo.com/quote/${encodeURIComponent(toYahooSymbol(snapshot.symbol, snapshot.market))}`;
    if (fact.source !== fundamentals.source || fact.sourceUrl !== url || fact.label !== (growth ? 'Annual revenue growth' : 'Operating margin'))
        return unavailable('Source or metric differs.');
    const before = parseMarketReportDate(fact.reportingPeriod, acceptedAt);
    const cutoff = researchEvidenceCutoff(snapshot.fetchedAt, now);
    const after = cutoff && parseMarketReportDate(fundamentals.reportingPeriod, cutoff);
    if (!before || !after)
        return unavailable('Reporting or retrieval date unverified.');
    if (before !== after && !isAnnualShareSpan(before, after)) return unavailable('Fiscal periods are not comparable.');
    const value = growth ? fundamentals.revenueGrowthPercent : fundamentals.operatingMarginPercent;
    if (value === null || !Number.isFinite(value)) return unavailable('Current value unavailable.');
    if (!/^[+-]?\d+\.\d%$/.test(fact.value)) return unavailable('Saved percentage format differs.');
    const previous = Number(fact.value.slice(0, -1));
    const current = Number(value.toFixed(1));
    const change = Number((current - previous).toFixed(1));
    if (!Number.isFinite(change)) return unavailable('Saved percentage unavailable.');
    return { current, change, reason: null };
}

function reviewConditions(review: ResearchReviewSnapshot, snapshot: ResearchSnapshot, now: number, priceComparable: boolean) {
    const triggers = review.monitoringRules.structuredTriggers;
    const rules = triggers.rules.filter(rule => rule.enabled && rule.purpose === 'thesis-invalidation');
    if (!rules.length) return [];
    const evaluations = evaluateResearchStructuredTriggers({
        record: {
            symbol: snapshot.symbol, market: snapshot.market, lastReviewedAt: day(marketClockTime(review.reviewedAt)),
            acceptedEvidence: review.acceptedEvidence,
            monitoringRules: { ...review.monitoringRules, structuredTriggers: { ...triggers, rules } },
        },
        snapshot, snapshotStatus: 'available', catalyst: null, earningsStatus: 'unavailable', now: new Date(now),
    });
    return evaluations.map(({ rule, status }) => {
        const definition = structuredTriggerDefinition(rule.metric);
        const unit = definition.unit === 'price' ? researchPriceCurrency(review.decisionJournal.observedCurrency) ?? 'price units'
            : { days: 'days', percent: '%', ratio: '×', rsi: 'points' }[definition.unit];
        const label = `${definition.label} ${rule.operator} ${rule.threshold} ${unit}`;
        const price = review.decisionJournal.observedPrice;
        if (rule.metric !== 'price' || !priceComparable || !positive(price))
            return { id: rule.id, label, result: 'No comparable pair' };
        if (status === 'unavailable') return { id: rule.id, label, result: 'Fresh quote unavailable' };
        const then = rule.operator === 'above' ? price > rule.threshold : price < rule.threshold;
        const result = status === 'matched' ? (then ? 'Met at both dates' : 'Newly met')
            : (then ? 'No longer met' : 'Unmet at both dates');
        return { id: rule.id, label, result };
    });
}

function compareAssumptions(before: ResearchFactorAssumptionSet, after: ResearchFactorAssumptionSet) {
    if (before.migrationState !== 'current' || after.migrationState !== 'current') return null;
    const factors = new Set([...before.assumptions, ...after.assumptions].map(item => item.factor));
    return [...factors].map(factor => {
        const saved = before.assumptions.find(item => item.factor === factor);
        const current = after.assumptions.find(item => item.factor === factor);
        const status = !saved ? 'Added' : !current ? 'Removed'
            : saved.direction !== current.direction || saved.materiality !== current.materiality
                ? 'Assumption edited' : saved.evidenceDate !== current.evidenceDate
                    || saved.evidenceNote !== current.evidenceNote || saved.evidenceId !== current.evidenceId
                    ? 'Evidence edited' : 'Same assumption';
        return { factor, saved, current, status };
    });
}

export function sinceReview(record: ResearchRecord, snapshot: ResearchSnapshot, now: number, equity: boolean, chart = snapshot.chart) {
    if (record.market !== snapshot.market || record.symbol.toUpperCase() !== snapshot.symbol.toUpperCase()) return null;
    if (!record.reviewHistory.length) return { gap: 'No completed review for this listing.' } as const;
    const latest = Math.max(...record.reviewHistory.map(item => marketClockTime(item.reviewedAt)));
    const matches = record.reviewHistory.filter(item => marketClockTime(item.reviewedAt) === latest);
    if (matches.length !== 1 || !(latest <= now)) return { gap: 'Latest review date unavailable or ambiguous.' } as const;
    const review = matches[0];
    const price = comparePrice(review, snapshot, now);
    const anchor = resolveReviewChartAnchor('latest', [{ reviewedAt: day(latest) }], snapshot.chart.points, []);
    const updated = marketClockTime(record.updatedAt);
    const facts = review.acceptedEvidence.flatMap(item => item.sources.map(source => ({
        source, acceptedAt: item.acceptedAt,
        ...((marketClockTime(item.acceptedAt) <= latest && marketClockTime(snapshot.fetchedAt) >= latest)
            ? compareFact(source, item.acceptedAt, snapshot, equity, now)
            : { current: null, change: null, reason: 'Evidence timing unverified.' }),
    })));
    return {
        gap: null, review, price, anchor, facts,
        financials: equity ? financialChanges(review, snapshot, now, chart) : null,
        assumptions: updated >= latest && updated <= now
            ? compareAssumptions(review.factorAssumptions, record.factorAssumptions) : null,
        conditions: reviewConditions(review, snapshot, now, price.change !== null),
    };
}
