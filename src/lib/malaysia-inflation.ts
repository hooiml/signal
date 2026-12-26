export const inflationSource = {
    publisher: 'Department of Statistics Malaysia',
    url: 'https://data.gov.my/data-catalogue/cpi_headline_inflation',
    license: 'https://creativecommons.org/licenses/by/4.0/',
    changes: 'Filtered and formatted by Signal.',
};

export type InflationMonth = {
    date: string;
    division: 'overall';
    inflation_yoy: number | null;
    inflation_mom: number | null;
};

const percentage = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value) && value > -100 && value < 100 ? value : null;

// Keep calendar gaps visible. Never use a division, a duplicate or a future month as national evidence.
export function malaysiaInflation(payload: unknown, today = new Date().toISOString()): InflationMonth[] {
    if (!Array.isArray(payload) || payload.length > 12) return [];
    const months = new Map<string, InflationMonth>();
    for (const row of payload) {
        if (row?.division !== 'overall' || typeof row.date !== 'string'
            || !/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-01$/.test(row.date) || row.date >= today.slice(0, 7) + '-01') continue;
        if (months.has(row.date)) return [];
        months.set(row.date, {
            date: row.date, division: 'overall',
            inflation_yoy: percentage(row.inflation_yoy), inflation_mom: percentage(row.inflation_mom),
        });
    }
    const latest = [...months.keys()].sort().at(-1);
    if (!latest) return [];
    const cursor = new Date(latest);
    const history = Array.from({ length: 12 }, (): InflationMonth => {
        const date = cursor.toISOString().slice(0, 10);
        cursor.setUTCMonth(cursor.getUTCMonth() - 1);
        return months.get(date) ?? { date, division: 'overall', inflation_yoy: null, inflation_mom: null };
    });
    return history.some(row => row.inflation_yoy !== null || row.inflation_mom !== null) ? history : [];
}
