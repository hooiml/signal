'use client';

import { useState } from 'react';
import { earningsConcentration, earningsWeight, type EarningsCurrency, type EarningsSpan } from '@/lib/portfolio/earnings-concentration';
import styles from './v10-earnings-concentration.module.css';

const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function CurrencyCalendar({ today, exposure, span }: {
    today: string; exposure: EarningsCurrency; span: EarningsSpan;
}) {
    const [peakStart, setPeakStart] = useState<number | null>(null);
    const [dayIndex, setDayIndex] = useState<number | null>(null);
    const { currency, knownMarketValue, missingMarketValues } = exposure.summary;
    const { days, peaks } = earningsConcentration(today, exposure, span);
    const peak = peaks.find(item => item.start === peakStart) ?? peaks[0];
    if (!peak) return <p><strong>{currency}</strong> · {exposure.hasShare
        ? 'No priced earnings estimates in these 30 days.'
        : 'Peak unavailable. No priced holdings with a usable US earnings estimate.'}</p>;

    const range = (start: number) => span === 1 ? days[start].date : `${days[start].date} to ${days[start + span - 1].date}`;
    const selected = dayIndex === null ? days.slice(peak.start, peak.start + span) : [days[dayIndex]];
    const companies = selected.flatMap(day => day.companies);
    const share = (cents: number) => earningsWeight(cents / 100, knownMarketValue);
    return <section aria-label={`${currency} earnings concentration`} className={styles.currency}>
        <p aria-live="polite"><strong>{share(peak.cents)} of priced {currency} holdings</strong> · Peak {range(peak.start)} UTC</p>
        {peaks.length > 1 && <label className={styles.ties}>{peaks.length} tied windows
            <select value={peak.start} onChange={event => {
                setPeakStart(Number(event.target.value));
                setDayIndex(null);
            }}>
                {peaks.map(({ start }) => <option key={start} value={start}>{range(start)}</option>)}
            </select>
        </label>}
        {(exposure.gaps.length > 0 || missingMarketValues > 0) && <p>Partial coverage · Missing estimates ({exposure.gaps.length})
            {' '}· Unpriced positions excluded ({missingMarketValues}). See details below.</p>}
        <div className={styles.days} role="group" aria-label={`Daily share of priced ${currency} holdings`}>
            {days.map(({ date, cents, companies }, index) => {
                const inPeak = index >= peak.start && index < peak.start + span;
                const label = companies.length ? share(cents) : 'No priced estimate';
                return <button key={date} type="button" data-peak={inPeak} aria-pressed={dayIndex === index}
                    aria-label={`${date} · ${label}${inPeak ? ' · Peak' : ''}`}
                    onClick={() => setDayIndex(dayIndex === index ? null : index)}>
                    <span>{shortDate.format(new Date(date))}</span>
                    <span className={styles.track}><i style={{ width: `${cents / knownMarketValue}%` }} /></span>
                    <span>{companies.length ? label : '—'}</span>
                </button>;
            })}
        </div>
        <div aria-live="polite" className={styles.results}>
            <strong>{dayIndex === null ? 'Peak window' : days[dayIndex].date}
                {companies.length > 0 && (companies.length === 1 ? ' · 1 company' : ` · ${companies.length} companies`)}</strong>
            {dayIndex !== null && <button type="button" onClick={() => setDayIndex(null)}>Show peak window</button>}
            {companies.length ? <ul>{companies.map(({ event, name, sector, value }) =>
                <li key={event.symbol}><b>{name} ({event.symbol})</b> · {sector} · Estimated {event.sourceDate} · {earningsWeight(value, knownMarketValue)}</li>
            )}</ul> : <p>No priced estimate listed for this date.</p>}
        </div>
    </section>;
}

export function V10EarningsConcentration({ today, currencies }: {
    today: string; currencies: readonly EarningsCurrency[];
}) {
    const [span, setSpan] = useState<EarningsSpan>(3);
    return <section className={styles.panel} aria-label="Earnings concentration">
        <h4>Earnings concentration</h4>
        <p>Find the busiest stretch by value of priced holdings with US earnings estimates. Cash is excluded.</p>
        {currencies.some(item => item.reportingValue > 0) && <>
            <fieldset>
                <legend>Consecutive days</legend>
                {([1, 3, 7] as const).map(days => <label key={days}>
                    <input type="radio" name="earnings-span" checked={span === days} onChange={() => setSpan(days)} />
                    {days === 1 ? '1 day' : `${days} days`}
                </label>)}
            </fieldset>
            <p>Outlined dates form the peak. Select a day to inspect it. A dash means no priced estimate is listed.</p>
        </>}
        {currencies.map(exposure => <CurrencyCalendar key={exposure.summary.currency + span}
            today={today} exposure={exposure} span={span} />)}
    </section>;
}
