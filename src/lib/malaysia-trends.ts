import { inflationSource } from './malaysia-inflation';

const catalogue = 'https://data.gov.my/data-catalogue/';
export const trendSources = {
    mei: catalogue + 'economic_indicators',
    lfs: catalogue + 'lfs_month',
    ipi: catalogue + 'ipi',
    fx: catalogue + 'exchangerates_daily_1700',
    cpi: inflationSource.url,
    opr: 'https://data.bnm.gov.my/dataset/opr_decisions.csv',
    mgs: 'https://data.bnm.gov.my/dataset/benchmark_yields_daily.csv',
};
export type TrendSource = keyof typeof trendSources;
export const tenors = [3, 5, 7, 10, 20, 30];
export type TrendRow = { date: string; values: (number | null)[]; release?: string };
export type TrendHistory = { source: TrendSource; rows: TrendRow[]; calendarAvailable?: boolean };

export function monthWindow(last: string) {
    const cursor = new Date(last.slice(0, 7) + '-01');
    cursor.setUTCMonth(cursor.getUTCMonth() - 11);
    return Array.from({ length: 12 }, () => {
        const date = cursor.toISOString().slice(0, 10);
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
        return date;
    });
}
