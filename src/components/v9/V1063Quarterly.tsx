import type { ResearchQuarterly, SecQuarter } from '@/lib/types/research-snapshot';
import { financialPercentage } from '@/lib/research/financial-display';
import styles from './v9-workspace.module.css';
import local from './v1063-quarterly.module.css';

function margin(row: SecQuarter) {
    return financialPercentage(row.operatingIncome === null || row.revenue === 0 ? null : row.operatingIncome / row.revenue * 100);
}

function Filing({ row, cik }: { readonly row: SecQuarter; readonly cik: string }) {
    const url = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${row.accession.replaceAll('-', '')}/${row.accession}-index.html`;
    return <a href={url} target="_blank" rel="noopener noreferrer">{row.form} filed {row.filed}</a>;
}

export function V1063Quarterly({ quarterly, fmtCompact }: {
    readonly quarterly?: ResearchQuarterly;
    readonly fmtCompact: (amount: number | null) => string;
}) {
    const { current, prior, operatingCashYtd: cash } = quarterly ?? {};
    return <section className={`${styles.card} ${local.panel}`} aria-label="Latest reported quarter">
        <h2>Latest reported quarter</h2>
        {!quarterly || !current ? <p>No separate quarter available for the latest SEC reporting period.</p> : <>
            <p>Fiscal {quarterly.fiscalPeriod} · USD · {current.start} to {current.end}</p>
            <table>
                <thead><tr>
                    <th scope="col">Quarter ended</th>
                    <th scope="col">{current.end}</th>
                    <th scope="col">{prior?.end ?? 'Year ago'}</th>
                </tr></thead>
                <tbody>
                    <tr><th scope="row">Revenue</th><td>{fmtCompact(current.revenue)}</td><td>{prior ? fmtCompact(prior.revenue) : '—'}</td></tr>
                    <tr><th scope="row">Operating margin</th><td>{margin(current)}</td><td>{prior ? margin(prior) : '—'}</td></tr>
                    <tr><th scope="row">Net income</th><td>{fmtCompact(current.netIncome)}</td><td>{prior ? fmtCompact(prior.netIncome) : '—'}</td></tr>
                </tbody>
            </table>
            {!prior && <p>Same quarter last year unavailable on a comparable basis.</p>}
            {cash && <p>Operating cash flow · {quarterly.fiscalPeriod === 'Q4' ? 'Full fiscal year' : 'Year to date'} ({cash.start} to {current.end}) <strong>USD {fmtCompact(cash.value)}</strong></p>}
            <div className={local.filings}>
                <span>{prior?.accession === current.accession ? 'Both periods' : 'Current'} · <Filing row={current} cik={quarterly.cik} /></span>
                {prior && prior.accession !== current.accession && <span>Year ago · <Filing row={prior} cik={quarterly.cik} /></span>}
            </div>
        </>}
    </section>;
}
