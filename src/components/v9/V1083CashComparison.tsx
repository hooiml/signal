import type { ResearchQuarterly } from '@/lib/types/research-snapshot';
import { financialPercentage } from '@/lib/research/financial-display';
import { cashConversionPercent } from '@/lib/research/v1083-cash-comparison';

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
    return <section aria-label="Cash flow and earnings">
        <p><strong>Cash flow and earnings</strong> · {span} · USD</p>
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
