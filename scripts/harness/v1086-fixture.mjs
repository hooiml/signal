import { quarterFixture } from './v1063-fixture.mjs';

export function quarterlyQuestionFixture(fetchedAt, stage = 'saved') {
    const response = quarterFixture(fetchedAt, stage === 'q4' || stage === 'rollover' ? 'q4' : 'both');
    const q = response.data.quarterly;
    if (stage === 'absent') delete response.data.quarterly;
    if (stage === 'revision') {
        Object.assign(q.current, { revenue: 325, form: '10-Q/A', filed: '2026-02-10', accession: '0000000001-26-000009' });
    }
    if (['next', 'missing', 'partial'].includes(stage)) {
        q.fiscalPeriod = 'Q3';
        q.operatingCashYtd = null;
        Object.assign(q.current, { start: '2026-01-01', end: '2026-03-31', filed: '2026-05-06',
            accession: '0000000001-26-000004', revenue: 360, operatingIncome: stage === 'partial' ? null : 36 });
        Object.assign(q.prior, { start: '2025-01-01', end: '2025-03-31', filed: '2025-05-06',
            accession: '0000000001-25-000004', revenue: 300 });
        if (stage === 'missing') q.prior = null;
    }
    if (stage === 'rollover') {
        q.fiscalPeriod = 'Q1';
        q.operatingCashYtd = null;
        Object.assign(q.current, { start: '2026-07-01', end: '2026-09-30', form: '10-Q', filed: '2026-11-04',
            accession: '0000000001-26-000005', revenue: 400, operatingIncome: 80 });
        Object.assign(q.prior, { start: '2025-07-01', end: '2025-09-30', form: '10-Q', filed: '2025-11-06',
            accession: '0000000001-25-000005', revenue: 320 });
    }
    return response;
}
