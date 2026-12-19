import type { ResearchMacroEvent, ResearchMacroIndicator, ResearchMacroReleaseStage } from '../types/research-calendar';
import { isResearchCalendarDate } from './calendar-input';

const BLS_ICS_URL = 'https://www.bls.gov/schedule/news_release/bls.ics';
const BEA_SCHEDULE_URL = 'https://www.bea.gov/news/schedule';
const BEA_ICS_URL = `${BEA_SCHEDULE_URL}/ics/online-calendar-subscription.ics`;

const indicators = {
    cpi: { title: 'Consumer Price Index', category: 'inflation', detail: 'U.S. consumer inflation release.' },
    jobs: { title: 'Employment Situation', category: 'employment', detail: 'U.S. employment report.' },
    gdp: { title: 'GDP', category: 'growth', detail: 'U.S. gross domestic product release.' },
    pce: { title: 'PCE inflation', category: 'inflation', detail: 'BEA Personal Income and Outlays release with the PCE price index.' },
} as const;

const blsSeries = {
    cpi: {
        schedule: 'https://www.bls.gov/schedule/news_release/cpi.htm',
        scheduleDates: [
            '2026-11-10', '2026-12-10',
            '2027-01-13', '2027-02-11', '2027-03-10', '2027-04-13', '2027-05-12', '2027-06-10',
            '2027-07-14', '2027-08-11', '2027-09-14', '2027-10-14', '2027-11-10', '2027-12-10',
        ],
    },
    jobs: {
        schedule: 'https://www.bls.gov/schedule/news_release/empsit.htm',
        scheduleDates: [
            '2026-11-06', '2026-12-04',
            '2027-01-08', '2027-02-05', '2027-03-05', '2027-04-02', '2027-05-07', '2027-06-04',
            '2027-07-02', '2027-08-06', '2027-09-03', '2027-10-08', '2027-11-05', '2027-12-03',
        ],
    },
} as const;

type BlsIndicator = keyof typeof blsSeries;
type CalendarFeed = (url: string) => Promise<string>;
type ScheduleWindow = { readonly start: string; readonly end: string };
type ProviderSchedule = { readonly events: readonly ResearchMacroEvent[]; readonly warnings: readonly string[] };
type CalendarTime = { readonly date: string; readonly timeLabel: string | null };

const blsIndicators: readonly BlsIndicator[] = ['cpi', 'jobs'];
const calendarMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const easternTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

const cleanText = (value: string): string => value.replace(/<[^>]+>/g, ' ').replace(/&(?:nbsp|#160);/g, ' ').replace(/\s+/g, ' ').trim();

const release = (indicator: ResearchMacroIndicator, title: string, date: string, timeLabel: string | null, sourceUrl: string, detail: string = indicators[indicator].detail, releaseStage?: ResearchMacroReleaseStage): ResearchMacroEvent => {
    const { category } = indicators[indicator];
    const isBls = indicator === 'cpi' || indicator === 'jobs';
    const agencyId = isBls ? 'u-s-bureau-of-labor-statistics' : 'u-s-bureau-of-economic-analysis';
    return {
        id: `us-${category}-${date}-${agencyId}`,
        market: 'US',
        category,
        title,
        date,
        timeLabel,
        source: isBls ? 'U.S. Bureau of Labor Statistics' : 'U.S. Bureau of Economic Analysis',
        sourceUrl,
        detail,
        trackedSymbols: [],
        indicator,
        ...(releaseStage ? { releaseStage } : {}),
    };
};

const monthIndex = (name: string): number => calendarMonths.findIndex((month) => month.slice(0, 3).toLowerCase() === name.slice(0, 3).toLowerCase());

const scheduleDate = (value: string): string | null => {
    const parts = /^([a-z]{3,9})\.?\s+(\d{1,2}),\s+(\d{4})$/i.exec(value);
    if (!parts) return null;
    const month = monthIndex(parts[1]!);
    const date = `${parts[3]}-${String(month + 1).padStart(2, '0')}-${parts[2]!.padStart(2, '0')}`;
    return isResearchCalendarDate(date) ? date : null;
};

const scheduleTime = (value: string): string | null => {
    const parts = /^(0?[1-9]|1[0-2]):([0-5]\d)\s+(AM|PM)$/i.exec(value);
    if (!parts) return null;
    const hour = Number(parts[1]) % 12 + (parts[3]?.toUpperCase() === 'PM' ? 12 : 0);
    return `${String(hour).padStart(2, '0')}:${parts[2]} ET`;
};

export const parseBlsReleaseScheduleHtml = (html: string, indicator: BlsIndicator): readonly ResearchMacroEvent[] => {
    const events: ResearchMacroEvent[] = [];
    for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
        const [period, dateText, timeText] = [...row[1]!.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((match) => cleanText(match[1]!));
        if (!period || !/^[a-z]+ \d{4}$/i.test(period)) continue;
        const date = scheduleDate(dateText ?? '');
        const time = scheduleTime(timeText ?? '');
        if (date && time) events.push(release(indicator, `${indicators[indicator].title} for ${period}`, date, time, blsSeries[indicator].schedule));
    }
    return events;
};

const parseCalendarTime = (value: string, parameters: string): CalendarTime | null => {
    const stamp = /^(\d{4})(\d{2})(\d{2})(?:T([01]\d|2[0-3])([0-5]\d)(?:[0-5]\d)?(Z)?)?$/.exec(value.trim());
    if (!stamp) return null;
    const date = `${stamp[1]}-${stamp[2]}-${stamp[3]}`;
    if (!isResearchCalendarDate(date)) return null;
    if (!stamp[4]) return { date, timeLabel: null };
    const time = `${stamp[4]}:${stamp[5]}`;
    if (!stamp[6]) return { date, timeLabel: `${time} ${/TZID="?America\/New_York\b/i.test(parameters) ? 'ET' : 'source local time'}` };
    const parts = Object.fromEntries(easternTime.formatToParts(new Date(`${date}T${time}:00Z`)).map(({ type, value }) => [type, value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, timeLabel: `${parts.hour}:${parts.minute} ET` };
};

const icsFields = (ics: string): readonly { readonly title: string; readonly startsAt: CalendarTime; readonly url?: string }[] => {
    const events: { title: string; startsAt: CalendarTime; url?: string }[] = [];
    const unfolded = ics.replace(/\r?\n[ \t]/g, '').replace(/\r\n/g, '\n');
    for (const [, body] of unfolded.matchAll(/^BEGIN:VEVENT\n([\s\S]*?)^END:VEVENT\s*$/gm)) {
        if (!body || /^STATUS:CANCELLED\s*$/mi.test(body)) continue;
        const title = body.match(/^SUMMARY(?:;[^:]*)?:(.+)$/m)?.[1]?.replace(/\\([,;\\])/g, '$1').trim();
        const start = body.match(/^DTSTART([^:]*):(.+)$/m);
        const startsAt = parseCalendarTime(start?.[2] ?? '', start?.[1] ?? '');
        if (!title || title.length > 200 || !startsAt) continue;
        const url = body.match(/^URL(?:;[^:]*)?:(.+)$/m)?.[1]?.trim();
        events.push({ title, startsAt, ...(url ? { url } : {}) });
    }
    return events;
};

export const parseBlsCalendarIcs = (ics: string): readonly ResearchMacroEvent[] => icsFields(ics).flatMap(({ title, startsAt, url }) => {
    const indicator = /^consumer price index\b/i.test(title) ? 'cpi' : /^(?:the )?employment situation\b/i.test(title) ? 'jobs' : null;
    if (!indicator) return [];
    const sourceUrl = url?.startsWith('https://www.bls.gov/') ? url : blsSeries[indicator].schedule;
    return [release(indicator, title, startsAt.date, startsAt.timeLabel, sourceUrl)];
});

export const parseBeaCalendarIcs = (ics: string): readonly ResearchMacroEvent[] => icsFields(ics).flatMap(({ title, startsAt }) => {
    const pce = /^personal income and outlays\b/i.test(title);
    const gdp = /^(?:GDP|Gross Domestic Product)(?:,| \()/i.test(title);
    if (!pce && !gdp) return [];
    const stage = title.match(/\b(advance|second|third) estimate\b/i)?.[1]?.toLowerCase() as ResearchMacroReleaseStage | undefined;
    return [release(pce ? 'pce' : 'gdp', pce ? `PCE inflation · ${title}` : title, startsAt.date, startsAt.timeLabel, BEA_SCHEDULE_URL, undefined, pce ? undefined : stage)];
});

// Official series schedules checked December 2026. Each copied row covers the preceding month.
const scheduledBlsCopy = (indicator: BlsIndicator): readonly ResearchMacroEvent[] => blsSeries[indicator].scheduleDates.map((date) => {
    const reference = new Date(`${date.slice(0, 7)}-01T00:00:00Z`);
    reference.setUTCDate(0);
    const period = `${calendarMonths[reference.getUTCMonth()]} ${reference.getUTCFullYear()}`;
    return release(indicator, `${indicators[indicator].title} for ${period}`, date, '08:30 ET', blsSeries[indicator].schedule, `${indicators[indicator].detail} From the published BLS schedule copy.`);
});

const blsPeriod = (event: ResearchMacroEvent): string => {
    const period = /\b([a-z]+)\s+(\d{4})[.)]?$/.exec(event.title.toLowerCase());
    const month = period ? monthIndex(period[1]!) : -1;
    return month < 0 ? event.date.slice(0, 7) : `${period?.[2]}-${String(month + 1).padStart(2, '0')}`;
};

const windowMonths = ({ start, end }: ScheduleWindow): readonly string[] => {
    const month = new Date(`${start.slice(0, 7)}-01T00:00:00Z`);
    const months: string[] = [];
    while (month.toISOString().slice(0, 10) <= end) {
        months.push(month.toISOString().slice(0, 7));
        month.setUTCMonth(month.getUTCMonth() + 1);
    }
    return months;
};

const withPreviousDates = (events: readonly ResearchMacroEvent[], today: string): readonly ResearchMacroEvent[] => {
    const previousDates = new Map<string, string>();
    const series = (event: ResearchMacroEvent) => event.indicator === 'gdp' && !event.releaseStage ? null : `${event.indicator}:${event.releaseStage ?? ''}`;
    return [...events].sort((left, right) => left.date.localeCompare(right.date)).map((event) => {
        const key = series(event);
        if (!key) return event;
        if (event.date < today) {
            previousDates.set(key, event.date);
            return event;
        }
        const previousDate = previousDates.get(key);
        return previousDate ? { ...event, previousDate } : event;
    });
};

export const fetchBlsReleaseSchedule = async (window: ScheduleWindow, getText: CalendarFeed): Promise<ProviderSchedule> => {
    const [feed, cpiTable, jobsTable] = await Promise.allSettled([
        getText(BLS_ICS_URL).then(parseBlsCalendarIcs),
        getText(blsSeries.cpi.schedule).then((html) => parseBlsReleaseScheduleHtml(html, 'cpi')),
        getText(blsSeries.jobs.schedule).then((html) => parseBlsReleaseScheduleHtml(html, 'jobs')),
    ]);
    const tables = { cpi: cpiTable, jobs: jobsTable };
    const warnings: string[] = [];
    const events = blsIndicators.flatMap((indicator) => {
        const table = tables[indicator];
        const live = new Map<string, ResearchMacroEvent>();
        for (const event of feed.status === 'fulfilled' ? feed.value.filter((event) => event.indicator === indicator) : []) live.set(blsPeriod(event), event);
        for (const event of table.status === 'fulfilled' ? table.value : []) live.set(blsPeriod(event), event);
        const liveMonths = new Set([...live.values()].map((event) => event.date.slice(0, 7)));
        const fallback = scheduledBlsCopy(indicator).filter((event) => !live.has(blsPeriod(event)) && !liveMonths.has(event.date.slice(0, 7)));
        if (fallback.some((event) => event.date >= window.start && event.date <= window.end)) warnings.push(`Live BLS ${indicators[indicator].title} dates are incomplete. Showing dates from the published schedule copy where available.`);
        const combined = [...live.values(), ...fallback];
        const coveredMonths = new Set(combined.map((event) => event.date.slice(0, 7)));
        const missing = windowMonths(window).filter((month) => !coveredMonths.has(month));
        if (missing.length) warnings.push(`BLS ${indicators[indicator].title} release coverage is unavailable for ${missing.join(', ')}.`);
        return combined;
    });
    return { events: withPreviousDates(events, window.start), warnings };
};

export const fetchBeaReleaseSchedule = async (window: ScheduleWindow, getText: CalendarFeed): Promise<ProviderSchedule> => {
    const events = await getText(BEA_ICS_URL).then(parseBeaCalendarIcs).catch(() => []);
    const warnings = (['gdp', 'pce'] as const).flatMap((indicator) => {
        const coveredMonths = new Set(events.filter((event) => event.indicator === indicator).map((event) => event.date.slice(0, 7)));
        const missing = windowMonths(window).filter((month) => !coveredMonths.has(month));
        return missing.length ? [`BEA ${indicators[indicator].title} release dates were not found for ${missing.join(', ')}.`] : [];
    });
    return { events: withPreviousDates(events, window.start), warnings };
};
