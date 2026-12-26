import { useEffect, useMemo, useState } from 'react';
import { parseMarketReportDate } from '@/lib/market-observation-date';
import { discoveryUtcDay, validDiscoveryQuoteTime } from '@/lib/research/discovery-history';
import { alignedPullbackQuote, pullbackSplitCoverageStart, qualityPullbacks } from '@/lib/research/discovery-pullbacks';
import { recordedTradingChecks } from '@/lib/research/discovery-sessions';
import { isAnnualShareSpan } from '@/lib/research/metric-provenance';
import type { DiscoveryResponse, DiscoveryRisk, QualityDiscoveryResult } from '@/lib/types/research-discovery';

const key = 'signal-v10-us-pullbacks-v1';
const limit = 10;
const lifetime = 120;
const bands: DiscoveryRisk[] = ['low', 'moderate', 'high'];
type Match = ReturnType<typeof qualityPullbacks>['matches'][number];
type Sample = {
    symbol: string; version: string; date: string; generatedAt: string;
    price: number; peak: number; peakDate: string; risk: DiscoveryRisk | null;
    margin: number; annual: string;
};

function validSample(item: Sample) {
    return item && typeof item.symbol === 'string' && /^[A-Z0-9.-]{1,15}$/.test(item.symbol)
        && typeof item.version === 'string' && item.version.length > 0 && item.version.length <= 64
        && validDiscoveryQuoteTime(item.generatedAt) && parseMarketReportDate(item.date, item.generatedAt)
        && parseMarketReportDate(item.peakDate, item.date) && item.peakDate < item.date
        && discoveryUtcDay(item.date) - discoveryUtcDay(item.peakDate) <= 30
        && Number.isFinite(item.price) && item.price > 0 && Number.isFinite(item.peak) && item.peak > 0
        && item.price / item.peak <= 0.95 && (item.risk === null || bands.includes(item.risk))
        && Number.isFinite(item.margin) && !!parseMarketReportDate(item.annual, item.date);
}

function withinLifetime(date: string, today: string) {
    const age = discoveryUtcDay(today) - discoveryUtcDay(date);
    return age >= 0 && age <= lifetime;
}

// Keep the first qualifying session through repeat visits, even during a deeper decline.
export function recordPullbacks(storage: Storage, matches: readonly Match[], data: DiscoveryResponse,
    today = new Date().toISOString()) {
    const raw = storage.getItem(key);
    let saved: unknown;
    try { saved = raw && raw.length <= 8192 ? JSON.parse(raw) : []; }
    catch { saved = []; }
    const next: Sample[] = Array.isArray(saved) && saved.length <= limit
        ? saved.filter(item => validSample(item) && withinLifetime(item.date, today)) : [];
    const date = data.dailyChanges?.date;
    const version = data.rankingVersion;
    if (date && version && validDiscoveryQuoteTime(data.generatedAt) && withinLifetime(date, today)
        && !next.some(item => Date.parse(item.generatedAt) > Date.parse(data.generatedAt))) {
        for (const { row, peak, peakDate, margin, annual } of matches) {
            if (next.some(item => item.symbol === row.symbol && item.version === version)) continue;
            const sample = { symbol: row.symbol, version, date, generatedAt: data.generatedAt, price: row.price,
                peak, peakDate, margin, annual, risk: recordedTradingChecks(row) ? row.risk : null };
            if (validSample(sample)) next.push(sample);
        }
    }
    const recent = next.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
    const value = JSON.stringify(recent);
    if (recent.length && value !== raw) storage.setItem(key, value);
    else if (!recent.length && raw) storage.removeItem(key);
    return recent;
}

function marginOutcome(sample: Sample, row: QualityDiscoveryResult, date: string) {
    const check = row.qualityCoverage?.checks.find(item => item.key === 'operatingMarginPercent');
    const annual = check?.reportingPeriods[0];
    if (!annual || check.reportingPeriods.length !== 1 || !parseMarketReportDate(annual, date)
        || check.value === null || !Number.isFinite(check.value)) return null;
    if (annual === sample.annual) return check.value === sample.margin
        ? 'No newer annual period · ' + annual
        : 'Same period, different figure · ' + annual;
    if (!isAnnualShareSpan(sample.annual, annual)) return null;
    const direction = check.value < sample.margin ? 'weakened' : check.value > sample.margin ? 'improved' : 'unchanged';
    return direction + ' · ' + sample.margin.toFixed(1) + '% (' + sample.annual + ') → '
        + check.value.toFixed(1) + '% (' + annual + ')';
}

export function pullbackOutcomes(samples: readonly Sample[], data: DiscoveryResponse, today = new Date().toISOString()) {
    const date = data.dailyChanges?.date;
    if (!date) return [];
    const rows = [...data.candidates, ...data.contenders, ...data.emergingCandidates, ...(data.recoveryCandidates ?? [])];
    return samples.flatMap(sample => {
        if (sample.version !== data.rankingVersion || sample.date >= date
            || !withinLifetime(sample.date, today)
            || !(Date.parse(data.generatedAt) > Date.parse(sample.generatedAt))) return [];
        const row = rows.find(item => item.symbol === sample.symbol);
        const observed = row && alignedPullbackQuote(row, data);
        const aligned = row && observed && Date.parse(observed) > Date.parse(sample.generatedAt)
            && data.scanCoverage?.checkedSymbols.includes(sample.symbol);
        // The original peak was already covered through the pullback. Bridge from that session onward.
        const start = row && pullbackSplitCoverageStart(row, date);
        const price = aligned && start && start <= sample.date ? row.price : null;
        const change = price === null ? null : (price / sample.price - 1) * 100;
        const risk = aligned && sample.risk && recordedTradingChecks(row)
            ? (row.risk === sample.risk ? 'unchanged' : bands.indexOf(row.risk) > bands.indexOf(sample.risk)
                ? 'increased' : 'decreased') + ' · ' + sample.risk + ' → ' + row.risk : null;
        return [{ sample, date, price: Number.isFinite(change) ? price : null, change,
            priceGap: !row ? 'Outside the loaded lists' : !aligned ? 'No verified quote session'
                : row.valuation.gap === 'split' ? 'Split detected' : 'Incomplete split coverage',
            risk, margin: row ? marginOutcome(sample, row, date) : null }];
    });
}

export function usePullbackHistory(rows: readonly QualityDiscoveryResult[], data: DiscoveryResponse) {
    const result = useMemo(() => qualityPullbacks(rows, data), [rows, data]);
    const [samples, setSamples] = useState<Sample[] | null>([]);
    useEffect(() => {
        let active = true;
        const record = () => active ? recordPullbacks(localStorage, result.matches, data) : [];
        const update = navigator.locks ? navigator.locks.request(key, record) : Promise.resolve().then(record);
        void update.then(next => { if (active) setSamples(next); })
            .catch(() => { if (active) setSamples(null); });
        return () => { active = false; };
    }, [result, data]);
    return { ...result, unavailable: samples === null, outcomes: pullbackOutcomes(samples ?? [], data) };
}
