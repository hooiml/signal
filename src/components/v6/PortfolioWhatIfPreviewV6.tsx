import type { buildPortfolioSimulationPreviews } from '@/lib/portfolio/simulation-preview';
import {
    researchFactorDirectionLabels,
    researchFactorTaxonomy,
    type PortfolioFactorAggregate,
} from '@/lib/research/factor-exposure';
import { researchFactorDirections, researchFactorIds, type ResearchFactorDirection } from '@/lib/types/research';
import { getThemeV6, type ResearchThemeV6 } from './research-v6';

type Preview = ReturnType<typeof buildPortfolioSimulationPreviews>[number];

const directionValues = {
    'benefits-when-rises': ['benefitsKnownValue', 'benefitsSharePercent'],
    'harmed-when-rises': ['harmedKnownValue', 'harmedSharePercent'],
    mixed: ['mixedKnownValue', 'mixedSharePercent'],
} as const;

function formatExposure(
    state: Preview['before'],
    exposure: PortfolioFactorAggregate | undefined,
    direction: ResearchFactorDirection,
    money: Intl.NumberFormat,
) {
    if (state.positionCount > 0 && state.positionCount === state.missingValues) return 'Unavailable';
    const [value, share] = directionValues[direction];
    const percent = exposure ? exposure[share] : state.pricedValue > 0 ? 0 : null;
    return `${money.format(exposure?.[value] ?? 0)}${percent === null ? '' : ` (${percent}%)`}`;
}

const formatWeight = (weight: number | null) => weight === null ? 'Unavailable' : `${weight}%`;

export function PortfolioWhatIfPreviewV6({ previews, theme }: {
    readonly previews: readonly Preview[];
    readonly theme: ResearchThemeV6;
}) {
    const styles = getThemeV6(theme);
    return (
        <div className="mt-3 space-y-3 text-xs">
            {previews.map(({ accountLabel, currency, before, after, singles, sectors }) => {
                const money = new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 2 });
                const beforeFactors = new Map(before.factors.map(exposure => [exposure.factor, exposure]));
                const afterFactors = new Map(after.factors.map(exposure => [exposure.factor, exposure]));
                const factors = researchFactorIds.filter(factor => beforeFactors.has(factor) || afterFactors.has(factor));
                const policyChanges = [
                    ...singles.map(check => ({ ...check, scope: 'Single-name' })),
                    ...sectors.map(check => ({ ...check, scope: 'Sector' })),
                ];
                return (
                    <section key={`${accountLabel}:${currency}`} aria-label={`${accountLabel} · ${currency} preview`}
                        className={'min-w-0 rounded-md border p-3 ' + styles.panelUtility}>
                        <h4 className={'wrap-anywhere font-bold ' + styles.textPrimary}>{accountLabel} · {currency}</h4>
                        <div className="mt-2 grid gap-3 lg:grid-cols-2">
                            <div className="min-w-0">
                                <h5 className={'font-bold ' + styles.textPrimary}>Policy concentration</h5>
                                <p className={'mt-1 ' + styles.textMuted}>Weights use holdings and cash. Checks cover matched listings and known sectors.</p>
                                {(!before.weightsAvailable || !after.weightsAvailable) && (
                                    <p className={'mt-1 ' + styles.textMuted}>Some weights are unavailable with missing prices or no positive account value.</p>
                                )}
                                {policyChanges.length > 0 ? (
                                    <ul className="mt-2 space-y-1">
                                        {policyChanges.map(({ scope, label, status, before, after, limit }) => (
                                            <li key={`${scope}:${label}`} className="wrap-anywhere">
                                                <strong>{status}</strong> · {scope} · {label} · {formatWeight(before)} → {formatWeight(after)} ({limit}% limit)
                                            </li>
                                        ))}
                                    </ul>
                                ) : <p className={'mt-2 ' + styles.textMuted}>No evaluated concentration breaches.</p>}
                            </div>
                            <div className="min-w-0">
                                <h5 className={'font-bold ' + styles.textPrimary}>Declared factor exposure</h5>
                                {factors.length > 0 ? (
                                    <>
                                        <p className={'mt-1 ' + styles.textMuted}>
                                            Before → after. Shares use priced holdings: {money.format(before.pricedValue)} → {money.format(after.pricedValue)}.
                                            {before.missingValues || after.missingValues
                                                ? ` Unpriced positions excluded: ${before.missingValues} → ${after.missingValues}.` : ''}
                                        </p>
                                        {factors.map(factor => (
                                            <div key={factor} className="mt-2">
                                                <h6 className={'font-semibold ' + styles.textPrimary}>{researchFactorTaxonomy[factor].label}</h6>
                                                <dl className="mt-1 space-y-1">
                                                    {researchFactorDirections.map(direction => (
                                                        <div key={direction} className="flex flex-wrap justify-between gap-x-2">
                                                            <dt>{researchFactorDirectionLabels[direction]}</dt>
                                                            <dd className="tabular-nums">{formatExposure(before, beforeFactors.get(factor), direction, money)} → {formatExposure(after, afterFactors.get(factor), direction, money)}</dd>
                                                        </div>
                                                    ))}
                                                </dl>
                                            </div>
                                        ))}
                                    </>
                                ) : <p className={'mt-1 ' + styles.textMuted}>No declared factors for these positions.</p>}
                            </div>
                        </div>
                    </section>
                );
            })}
        </div>
    );
}
