import { researchFactorTaxonomy, type PortfolioFactorGroup } from '@/lib/research/factor-exposure';
import type { ResearchFactorId } from '@/lib/types/research';
import styles from './v9-workspace.module.css';
import portfolio from './v9-portfolio.module.css';

const segment = (label: string, className: string) => ({ label, className, count: 0, unpriced: 0, cents: 0 });

export function V9FactorExposureBar({ group, factor, highOnly }: {
    readonly group: PortfolioFactorGroup;
    readonly factor: ResearchFactorId;
    readonly highOnly: boolean;
}) {
    const directions = {
        'benefits-when-rises': segment('Benefits', styles.factorSegUp),
        mixed: segment('Mixed', styles.factorSegMixed),
        'harmed-when-rises': segment('Harmed', styles.factorSegDown),
    };
    const filtered = segment('Below high materiality', portfolio.filtered);
    const unknown = segment('No assessment', portfolio.unassessed);
    const total = Math.round(group.knownValue * 100);
    // Rows without an assessment have no cell value. Their share is the priced remainder.
    unknown.cents = total;
    for (const row of group.rows) {
        const cell = row.cells[factor];
        const part = !cell ? unknown : highOnly && cell.assumption.materiality !== 'high'
            ? filtered : directions[cell.assumption.direction];
        part.count++;
        if (row.missingPrice) part.unpriced++;
        if (cell && cell.marketValue !== null) {
            const cents = Math.round(cell.marketValue * 100);
            part.cents += cents;
            unknown.cents -= cents;
        }
    }

    const parts = [...Object.values(directions), filtered, unknown].filter(part => part.count > 0);
    const covered = total - unknown.cents - filtered.cents;
    const assessed = group.rows.length - unknown.count - filtered.count;
    const money = new Intl.NumberFormat('en', { style: 'currency', currency: group.currency });
    const amount = (cents: number) => money.format(cents / 100);
    const percent = (cents: number) => {
        const rounded = Math.round(cents / total * 100);
        if (rounded === 0 && cents > 0) return '<1%';
        if (rounded === 100 && cents < total) return '>99%';
        return `${rounded}%`;
    };
    const name = researchFactorTaxonomy[factor].label;

    return (
        <div className={`${styles.factorBarRow} ${portfolio.exposure}`} role="group" aria-label={`${name} · ${group.accountLabel} · ${group.currency}`}>
            <div className={styles.factorBarLabel}>
                <strong>{name}</strong>
                <span>
                    Covered {total > 0 && `${amount(covered)} of ${amount(total)} · ${percent(covered)} of priced value · `}
                    {assessed}/{group.rows.length} {group.rows.length === 1 ? 'holding' : 'holdings'}
                </span>
            </div>
            <div className={styles.factorBarTrack} aria-hidden="true">
                {parts.map(part => {
                    const weight = total > 0 ? part.cents : part.count;
                    return weight > 0 && <span key={part.label} className={part.className} style={{ flexGrow: weight }} />;
                })}
            </div>
            <div className={portfolio.exposureKey}>
                {parts.map(part => (
                    <span key={part.label}>
                        <i aria-hidden="true" className={part.className} />
                        {part.label} · {part.count} {part.count === 1 ? 'holding' : 'holdings'}
                        {total > 0 && part.count > part.unpriced && ` · ${amount(part.cents)} (${percent(part.cents)})`}
                        {part.unpriced > 0 && ` · ${part.unpriced} unpriced`}
                    </span>
                ))}
            </div>
        </div>
    );
}
