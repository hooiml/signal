import { annualReportingDates } from '@/lib/research/metric-provenance';
import { researchPriceCurrency } from '@/lib/research/price-format';
import { toYahooSymbol } from '@/lib/research/yahoo-research';
import type { AnnualCashFlowInputs, AnnualCurrencyMismatch, ResearchFundamentalPeriod, ResearchSnapshot } from '@/lib/types/research-snapshot';
import styles from './v9-research-compare.module.css';
import researchStyles from './v9-research.module.css';

const amountFormat = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 21 });
const compactFormat = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 4 });

function reportedAmount(value: number) {
    const exact = amountFormat.format(value);
    return Math.abs(value) >= 1_000_000 ? <abbr title={exact}>{compactFormat.format(value)}</abbr> : exact;
}

function amount(value: number | null | undefined, mismatches: readonly AnnualCurrencyMismatch[]) {
    if (value != null) return reportedAmount(value);
    if (!mismatches.length) return 'Unavailable';
    return <>{mismatches.map((item, index) => <div key={index}>
        {item.currency}{item.value != null && <> {reportedAmount(item.value)}</>}
        {item.cashFlowInputs && <CashFlowDetail inputs={item.cashFlowInputs} currency={item.currency} />}
    </div>)}
        <small className={styles.periodDetail}>Incompatible currency</small></>;
}

function periodSource(source: ResearchFundamentalPeriod['source'], supplied: string | null | undefined, providerSymbol: string) {
    const ticker = encodeURIComponent(providerSymbol);
    if (source === 'Yahoo Finance') {
        return <a href={`https://finance.yahoo.com/quote/${ticker}/financials/`} target="_blank" rel="noreferrer">Yahoo Finance financials</a>;
    }
    if (supplied && /^https:\/\/(?:(?:www\.)?sec\.gov\/Archives\/|data\.sec\.gov\/api\/xbrl\/companyfacts\/)/i.test(supplied)) {
        return <a href={supplied} target="_blank" rel="noreferrer">SEC EDGAR source</a>;
    }
    return <a href={`https://www.sec.gov/edgar/search/#/q=${ticker}`} target="_blank" rel="noreferrer">SEC EDGAR search</a>;
}

export function V9ProfitAndCashFlow({ snapshot }: { readonly snapshot: ResearchSnapshot }) {
    const { history, annualCurrencyMismatches = [] } = snapshot.fundamentals;
    const dates = annualReportingDates(snapshot.fundamentals).reverse().slice(0, 3);
    const providerSymbol = toYahooSymbol(snapshot.symbol, snapshot.market);
    return <section className={`${styles.profitHistory} ${researchStyles.financialHistory}`} aria-labelledby="v9-profit-title">
        <h3 id="v9-profit-title" tabIndex={-1} data-financial-evidence-anchor="">Profit and free cash flow</h3>
        {!dates.length ? <p>Annual history unavailable.</p> : <div className={styles.tableScroll}>
            <table aria-labelledby="v9-profit-title">
                <thead><tr><th scope="col">Fiscal year end</th><th scope="col">Net income</th><th scope="col">Free cash flow</th></tr></thead>
                <tbody>{dates.map(date => {
                    const period = history.find(row => row.reportingPeriod === date);
                    const mismatches = annualCurrencyMismatches.filter(item => item.reportingPeriod === date);
                    return <tr key={date}>
                        <th scope="row"><time dateTime={date}>{date}</time>
                            <span className={styles.periodDetail}>
                                {period && <><span>{researchPriceCurrency(period.currency) ?? 'Currency unavailable'}</span> · </>}
                                {periodSource(period?.source ?? snapshot.fundamentals.source ?? 'Yahoo Finance',
                                    period?.sourceUrl ?? mismatches[0]?.sourceUrl, providerSymbol)}
                            </span>
                        </th>
                        <td>{amount(period?.annualNetIncome, mismatches.filter(item => item.field === 'annualNetIncome'))}</td>
                        <td>{amount(period?.freeCashFlow, mismatches.filter(item => item.field === 'freeCashFlow'))}
                            {period?.cashFlowInputs && <CashFlowDetail inputs={period.cashFlowInputs} currency={period.currency} />}
                        </td>
                    </tr>;
                })}</tbody>
            </table>
        </div>}
    </section>;
}

function CashFlowDetail({ inputs, currency }: { inputs: AnnualCashFlowInputs; currency: string }) {
    if (inputs.operatingStart !== inputs.capitalStart) return <small className={styles.periodDetail}>
        {currency} fiscal periods differ. Operating cash flow starts {inputs.operatingStart}. Capital spending starts {inputs.capitalStart}.
    </small>;
    return <small className={styles.periodDetail}>
        Operating cash flow {reportedAmount(inputs.operatingCashFlow)}<br />
        Less capital spending {reportedAmount(inputs.capitalExpenditure)}
    </small>;
}
