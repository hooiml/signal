import type { DiscoveryQualityKey, QualityDiscoveryResult as Stock } from '../types/research-discovery';
import { matchDiscoveryFilters, type DiscoveryFilterState } from './discover-v9';
import {
    coverageLabels, customScreenScore, describeRules, earningsOffset, matchRules, stageLabels, valuationLabels, type ScreenRules,
} from './discovery-screen';

type Rule = Exclude<keyof ScreenRules, 'minCustomScore'>;
type Miss = { key: Rule; row: Stock; reason: string };

function individualRules(rules: ScreenRules) {
    // A custom threshold and its weights are one check. Each price bound is independently removable.
    return (Object.keys(rules) as (keyof ScreenRules)[]).filter((key): key is Rule => key !== 'minCustomScore')
        .map(key => ({
            key, rule: key === 'trendWeight' ? { trendWeight: rules.trendWeight, minCustomScore: rules.minCustomScore }
                : { [key]: rules[key] },
        }));
}

export function limitingFilters(rules: ScreenRules, matches: readonly Miss[]) {
    return individualRules(rules).map(({ key, rule }) => ({
        key, label: describeRules(rule).join(''), matches: matches.filter(match => match.key === key),
    })).sort((a, b) => b.matches.length - a.matches.length);
}

function explain(row: Stock, rules: ScreenRules, key: Rule, generatedAt: string) {
    const check = (field: DiscoveryQualityKey) => row.qualityCoverage?.checks.find(c => c.key === field)?.value;
    function gap(label: string, actual: number | null | undefined, target: number | undefined, unit = 'percentage point') {
        if (actual == null || target === undefined) return null;
        const suffix = unit === 'percentage point' ? '%' : '';
        const delta = Number(Math.abs(target - actual).toPrecision(12));
        const above = actual > target;
        return `${label} ${actual}${suffix} · ${target}${suffix} ${above ? 'maximum' : 'minimum'} · ${delta} ${unit}${delta === 1 ? '' : 's'} ${above ? 'over' : 'short'}`;
    }
    switch (key) {
        case 'minScore': return gap('Score', row.discoveryScore, rules.minScore, 'point');
        case 'minQuality': return gap('Quality', row.qualityScore, rules.minQuality, 'point');
        case 'trendWeight': return gap('Custom score', customScreenScore(row, rules.trendWeight!), rules.minCustomScore, 'point');
        case 'min3m': case 'max3m': return gap('3M change', row.momentum3MonthPercent, rules[key]);
        case 'min6m': case 'max6m': return gap('6M change', row.momentum6MonthPercent, rules[key]);
        case 'minRevenueGrowth': return gap('Revenue growth', check('revenueGrowthPercent'), rules[key]);
        case 'minGrossMargin': return gap('Gross margin', check('grossMarginPercent'), rules[key]);
        case 'minOperatingMargin': return gap('Operating margin', check('operatingMarginPercent'), rules[key]);
        case 'maxShareChange': return gap('Share count change', check('shareChangePercent'), rules[key]);
        case 'earningsDays': return gap('Days to earnings', earningsOffset(row.catalyst?.date, generatedAt), rules[key], 'day');
        case 'stage': return `Trend stage · ${stageLabels[row.earlyTrendStage]} · requires ${stageLabels[rules.stage!]}`;
        case 'valuation': return row.valuation.guardrail === 'unavailable' ? null
            : `Valuation · ${valuationLabels[row.valuation.guardrail]} · requires ${valuationLabels[rules.valuation!]}`;
        case 'coverage': return `Coverage · ${coverageLabels[rules.coverage === 'full' ? 'partial' : 'full']} · requires ${coverageLabels[rules.coverage!]}`;
    }
}

export function almostMatched(
    rows: readonly Stock[], filters: DiscoveryFilterState, savedSymbols: ReadonlySet<string>,
    generatedAt: string, retainedAt?: ReadonlyMap<string, string>,
) {
    const { rules, ...scope } = filters;
    const matches: Miss[] = [];
    let unknown = 0;
    if (!rules) return { matches, unknown };
    // A known failure takes precedence over missing data in the full matcher.
    const checks = individualRules(rules);
    for (const row of rows) {
        if (matchDiscoveryFilters(row, scope, savedSymbols) !== 'matches') continue;
        const misses: Rule[] = [];
        let incomplete = false;
        for (const { key, rule } of checks) {
            const result = key === 'earningsDays' && retainedAt?.has(row.symbol) ? 'unknown' : matchRules(row, rule, generatedAt);
            if (result === 'unknown') incomplete = true;
            if (result === 'outside-filters') misses.push(key);
        }
        if (misses.length > 1) continue;
        if (incomplete) unknown++;
        else if (misses.length === 1) {
            const reason = explain(row, rules, misses[0], generatedAt);
            if (reason) matches.push({ key: misses[0], row, reason });
        }
    }
    return { matches, unknown };
}
