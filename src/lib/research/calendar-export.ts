import type { ResearchCalendarEvent } from '../types/research-calendar';
import { fizlandCalendarUrl } from '../types/research-discovery';

// The grid moves overdue reviews to today. Their original deadlines belong in the file.
export function calendarDownloadEvents(events: readonly ResearchCalendarEvent[], start: string, end: string) {
    return events.filter(event => event.displayDate >= start && event.displayDate <= end && (
        event.type === 'review' || (event.type === 'earnings' && event.sourceDate >= start && event.sourceDate <= end)
    ));
}

function escapeText(value: string) {
    return value.replaceAll('\\', '\\\\').replace(/\r\n|\r|\n/g, '\\n')
        .replaceAll(';', '\\;').replaceAll(',', '\\,')
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, '');
}

const utf8 = new TextEncoder();

// RFC 5545 limits physical lines by octets, including the continuation space.
function foldLine(line: string) {
    let folded = '';
    let bytes = 0;
    for (const character of line) {
        const size = utf8.encode(character).length;
        if (bytes + size > 75) {
            folded += '\r\n ';
            bytes = 1;
        }
        folded += character;
        bytes += size;
    }
    return folded;
}

export function serializeResearchCalendar(events: readonly ResearchCalendarEvent[], coverage: string, generatedAt: string) {
    const stamp = new Date(generatedAt).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Signal//Discover Calendar//EN', 'CALSCALE:GREGORIAN',
        `X-SIGNAL-COVERAGE:${escapeText(coverage)}`];
    for (const event of events) {
        const earnings = event.type === 'earnings';
        const date = event.sourceDate.replaceAll('-', '');
        const summary = `${event.symbol} (${event.market}) · ${event.title}${earnings ? ' (estimated)' : ''}`;
        const description = [event.source, earnings ? 'Estimated date, unconfirmed by issuer.' : '', event.detail].filter(Boolean).join('\n');
        lines.push('BEGIN:VEVENT', `UID:${event.market}-${event.symbol}-${event.type}-${date}@calendar.signal`,
            `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${date}`, 'DURATION:P1D',
            `SUMMARY:${escapeText(summary)}`, `DESCRIPTION:${escapeText(description)}`);
        if (earnings) lines.push('STATUS:TENTATIVE');
        if (event.source === 'Fizland earnings calendar') lines.push(`URL:${fizlandCalendarUrl}`);
        lines.push('TRANSP:TRANSPARENT', 'END:VEVENT');
    }
    return [...lines, 'END:VCALENDAR'].map(foldLine).join('\r\n') + '\r\n';
}
