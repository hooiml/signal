import type { ResearchQuarterly } from '@/lib/types/research-snapshot';
import { financialPercentage } from '@/lib/research/financial-display';
import { cashConversionPercent, cashEarningsChanges } from '@/lib/research/v1083-cash-comparison';
import styles from './v9-workspace.module.css';

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumSignificantDigits: 21 });
const compact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumSignificantDigits: 4 });

function movement(change: number) {
    if (change === 0) return 'was unchanged';
    return `${change > 0 ? 'rose' : 'fell'} by ${compact.format(Math.abs(change))}`;
}

function difference(current: number, prior: number, change: number) {
    const previous = prior < 0 ? `(${dollars.format(prior)})` : dollars.format(prior);
    return `${dollars.format(current)} − ${previous} = ${dollars.format(change)}`;
}

export function V1083CashComparison({ quarterly, fmtCompact }: {
    readonly quarterly: ResearchQuarterly;
    readonly fmtCompact: (amount: number | null) => string;
}) {
    const { current, prior, operatingCashYtd: cash, cashComparison: comparison } = quarterly;
    if (!cash) return null;
    const span = quarterly.fiscalPeriod === 'Q4' ? 'Full fiscal year' : 'Year to date';
    if (!comparison || !prior) return <>
        <p>Operating cash flow · {span} ({cash.start} to {current.end}) <strong>USD {fmtCompact(cash.value)}</strong></p>
        <p>Cash flow and net income could not be matched for both periods.</p>
    </>;

    const { currentNetIncome, priorNetIncome, priorOperatingCash, priorStart } = comparison;
    const conversion = (amount: number, income: number) => financialPercentage(cashConversionPercent(amount, income));
    const changes = cashEarningsChanges(quarterly);
    return <section aria-label="Cash flow and earnings">
        <p><strong>Cash flow and earnings</strong> · {span} · USD</p>
        {changes ? <>
            <p>{changes.opposite && <strong>Opposite directions · </strong>}
                Compared with a year ago, operating cash flow {movement(changes.cashChange)}{' '}
                {changes.opposite ? 'while' : 'and'} net income {movement(changes.incomeChange)}.</p>
            <details className={styles.attentionDetails}>
                <summary>Gap {movement(changes.gapChange)} · Calculation</summary>
                <p>The gap is operating cash flow minus net income. Each change compares the current amount with a year ago.</p>
                <p>Operating cash flow change · {difference(cash.value, priorOperatingCash, changes.cashChange)}</p>
                <p>Net income change · {difference(currentNetIncome, priorNetIncome, changes.incomeChange)}</p>
                <p>Current gap · {difference(cash.value, currentNetIncome, changes.currentGap)}</p>
                <p>Year-ago gap · {difference(priorOperatingCash, priorNetIncome, changes.priorGap)}</p>
                <p>Gap change · {difference(changes.currentGap, changes.priorGap, changes.gapChange)}</p>
            </details>
        </> : <p>Dollar changes require valid amounts for two periods of equal length.</p>}
        <table aria-label="Cash flow and earnings">
            <thead><tr><th scope="col">Period</th><th scope="col">Current</th><th scope="col">Year ago</th></tr></thead>
            <tbody>
                <tr><th scope="row">From</th><td>{cash.start}</td><td>{priorStart}</td></tr>
                <tr><th scope="row">Through</th><td>{current.end}</td><td>{prior.end}</td></tr>
                <tr><th scope="row">Operating cash flow</th><td>{fmtCompact(cash.value)}</td><td>{fmtCompact(priorOperatingCash)}</td></tr>
                <tr><th scope="row">Net income</th><td>{fmtCompact(currentNetIncome)}</td><td>{fmtCompact(priorNetIncome)}</td></tr>
                <tr><th scope="row">Cash flow ÷ net income</th>
                    <td>{conversion(cash.value, currentNetIncome)}</td><td>{conversion(priorOperatingCash, priorNetIncome)}</td>
                </tr>
            </tbody>
        </table>
        {(currentNetIncome <= 0 || priorNetIncome <= 0) && <p>The percentage requires positive net income.</p>}
    </section>;
}
