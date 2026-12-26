import { MARKET_SCORE_MODEL_VERSION } from './market-calibration';
import { normalizeV220Aaii, normalizeV220PutCall, normalizeV220Vix } from './market-score-v220';
import { calculateCompositeScoreV2 } from './sentiment-calculator-v2';
import type { IndicatorData, MarketSignal } from './types/signal-v2';

// Only expose raw inputs whose units and production normalization can be reproduced.
function controlFor(item: IndicatorData, market: MarketSignal['metadata']['market']) {
    const unit = item.metadata?.unit;
    if (item.name === 'vix' && unit === 'VIX points') return { min: 5, max: 100, unit, normalize: normalizeV220Vix };
    if (market === 'MY' && item.name === 'vix' && unit === 'scaled model points') {
        return { min: 10, max: 80, unit, normalize: normalizeV220Vix };
    }
    if (market === 'US' && item.name === 'aaii' && unit === '% bullish') {
        return { min: 0, max: 100, unit, normalize: normalizeV220Aaii };
    }
    if (market === 'US' && item.name === 'put_call' && unit === 'put/call ratio') {
        return { min: 0, max: undefined, unit, normalize: normalizeV220PutCall };
    }
}

export function scoreSimulation(signal: MarketSignal, draft: Readonly<Record<string, string>>) {
    const { market, source_included: enableSocial, scoring_model_version: model } = signal.metadata;
    if (model !== MARKET_SCORE_MODEL_VERSION || enableSocial === undefined) return null;
    const config = { market, enableSocial, mode: signal.mode };
    const inputs = Object.values(signal.components).filter(item => item.enabled && item.weight > 0);
    const baseline = calculateCompositeScoreV2(inputs, config);
    if (!inputs.length || baseline.composite_score !== signal.composite_score || baseline.tier !== signal.tier
        || inputs.some(item => !baseline.components[item.name]
            || Math.abs(baseline.components[item.name].weight - item.weight) > 1e-8)) return null;

    const fields = inputs.flatMap(item => {
        const spec = controlFor(item, market);
        if (!spec || !Number.isFinite(item.value) || item.value < spec.min || (spec.max !== undefined && item.value > spec.max)
            || (item.name === 'put_call' && item.value === 0) || Math.abs(spec.normalize(item.value) - item.score) > 1e-8) return [];
        const text = draft[item.name] ?? String(item.value);
        const value = Number(text);
        const valid = text.trim() !== '' && Number.isFinite(value) && value >= spec.min
            && (spec.max === undefined ? value > 0 : value <= spec.max);
        return [{ ...spec, item, text, value, valid }];
    });
    if (!fields.length) return null;
    const hypothetical = fields.every(field => field.valid) ? calculateCompositeScoreV2(inputs.map(item => {
        const field = fields.find(candidate => candidate.item === item);
        return field ? { ...item, value: field.value, score: field.normalize(field.value) } : item;
    }), config) : null;
    return { fields, hypothetical, fixed: inputs.filter(item => !fields.some(field => field.item === item)) };
}
