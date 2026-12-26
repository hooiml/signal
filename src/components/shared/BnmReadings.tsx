import { marketTimestampLabel } from '@/lib/market-display';
import { parseMarketReportDate } from '@/lib/market-observation-date';
import type { BnmObservation, MalaysiaSeries } from '@/lib/types/market-context';

const percent = (value: number) => value.toFixed(2) + '%';

function valid(item: BnmObservation | null) {
    return item && Number.isFinite(item.value) && parseMarketReportDate(item.date)
        && (item.stale === null || item.stale === 'age' || item.stale === 'refresh');
}

function freshness(item: BnmObservation) {
    if (item.stale === 'refresh') return ' · Stale — refresh failed';
    if (item.stale === 'age') return ' · Stale observation';
    return '';
}

export function BnmReadings({ series }: { series: MalaysiaSeries }) {
    const { opr, mgs, myor, bills } = series;
    return <div data-testid="bnm-readings" className="space-y-2 wrap-anywhere tabular-nums">
        {opr && valid(opr) ? <p><b>Overnight policy rate · {percent(opr.value)}</b><br />
            Decision {marketTimestampLabel(opr.date)}{freshness(opr)}</p>
            : <p>Overnight policy rate unavailable.</p>}
        {mgs && valid(mgs) && Number.isFinite(mgs.threeYear) && Number.isFinite(mgs.tenYear) ? <p>
            <b>Government bond yields · MGS</b><br />
            3Y {percent(mgs.threeYear)} · 10Y {percent(mgs.tenYear)} · Spread {mgs.value.toFixed(2)} pp<br />
            Traded {marketTimestampLabel(mgs.date)}{freshness(mgs)}
            {mgs.gap && parseMarketReportDate(mgs.gap.date) && typeof mgs.gap.missing === 'string' && <>
                <br />{mgs.gap.missing} missing on {marketTimestampLabel(mgs.gap.date)}. Showing the latest common date.
            </>}
        </p> : <p>Government bond yields unavailable. No matching 3Y and 10Y closes.</p>}
        {myor && valid(myor) && parseMarketReportDate(myor.published) ? <p><b>MYOR · {percent(myor.value)}</b><br />
            Observed {marketTimestampLabel(myor.date)} · Published {marketTimestampLabel(myor.published)}{freshness(myor)}</p>
            : <p>MYOR unavailable.</p>}
        {bills && valid(bills) ? <p><b>Treasury bills up to 3M · {percent(bills.value)}</b><br />
            Traded {marketTimestampLabel(bills.date)}{freshness(bills)}</p>
            : <p>Treasury bills up to 3M unavailable.</p>}
        <p>Source: Bank Negara Malaysia<br />
            Data and information are subject to <a className="underline" target="_blank" rel="noreferrer"
                href="https://data.bnm.gov.my/terms-of-use">Terms of Use for BNM Datasets</a></p>
    </div>;
}
