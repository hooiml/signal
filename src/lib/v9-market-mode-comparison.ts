import { MARKET_SCORE_MODEL_VERSION } from './market-calibration';
import { calculateCompositeScoreV2 } from './sentiment-calculator-v2';
import type { SignalConfig } from './signal-config';
import type { MarketSignal } from './types/signal-v2';

const sameNumber = (actual: number | undefined, expected: number) =>
    typeof actual === 'number' && Math.abs(actual - expected) < 1e-9;

const coverageFields = ['active_weight', 'missing_weight', 'neutral_baseline', 'active_points', 'neutral_points'] as const;

export function getMarketModeComparison(signal: MarketSignal | null, config: SignalConfig) {
    if (!signal || signal.mode !== config.mode) return null;
    const { metadata, components } = signal;
    if (metadata.market !== config.market || metadata.source_included !== config.enableSocial
        || metadata.scoring_model_version !== MARKET_SCORE_MODEL_VERSION) return null;

    const keys = Object.keys(components);
    if (keys.length === 0
        || Object.keys(metadata.data_freshness ?? {}).length !== keys.length
        || Object.keys(metadata.weight_distribution ?? {}).length !== keys.length
        || keys.some(key => {
            const item = components[key];
            return item.name !== key || !item.enabled || item.weight <= 0
                || metadata.data_freshness[key] !== item.last_updated
                || !sameNumber(metadata.weight_distribution?.[key], item.weight);
        })) return null;

    // Both lenses use the normalized observations from this response. Reproduce the service's
    // active reading before attributing any difference to the lens.
    const inputs = Object.values(components);
    const current = calculateCompositeScoreV2(inputs, config);
    const coverage = current.metadata.coverage_adjustment;
    if (!coverage || current.composite_score !== signal.composite_score || current.tier !== signal.tier
        || coverageFields.some(key => !sameNumber(metadata.coverage_adjustment?.[key], coverage[key]))
        || keys.some(key => {
            const item = current.components[key];
            return !item || item.signal !== components[key].signal || !sameNumber(components[key].weight, item.weight);
        })) return null;

    const other = calculateCompositeScoreV2(inputs, { ...config, mode: config.mode === 'standard' ? 'contrarian' : 'standard' });
    if (keys.some(key => !sameNumber(other.components[key]?.weight, current.components[key].weight))) return null;
    return config.mode === 'standard' ? { momentum: current, contrarian: other } : { momentum: other, contrarian: current };
}
