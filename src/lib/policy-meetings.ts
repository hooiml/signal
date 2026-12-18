// Maintained calendar dates only. Verify against the linked central bank calendars before extending.
export const FOMC_URL = 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm';
export const BNM_URL = 'https://www.bnm.gov.my/en/our-roles/monetary-stability/monetary-policy-committee/mpc-meeting-calendar/';
// Published 5 Nov 2026, including the 2027 decision dates.
export const BNM_2027_SCHEDULE_URL = 'https://www.bnm.gov.my/en/news/monetary-policy-statement-147/';
// Revised tentative schedule, 12 Nov 2026 (supersedes the Sep 2025 release).
export const FOMC_2027_SCHEDULE_URL = 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm';
export const FOMC_DECISION_SCHEDULE: Readonly<Record<number, readonly string[]>> = {
    2026: ['2026-01-28', '2026-03-18', '2026-04-29', '2026-06-17', '2026-07-29', '2026-09-16', '2026-10-28', '2026-12-09'],
    2027: ['2027-01-27', '2027-03-17', '2027-04-28', '2027-06-09', '2027-07-28', '2027-09-15', '2027-11-17'],
};
// Strategy-only meeting: not an interest-rate decision or countdown target.
export const FOMC_STRATEGY_DATES: readonly string[] = ['2027-10-27'];

export const BNM_MPC_SCHEDULE: Readonly<Record<number, readonly string[]>> = {
    2026: ['2026-01-22', '2026-03-05', '2026-05-07', '2026-07-09', '2026-09-03', '2026-11-05'],
    2027: ['2027-01-21', '2027-03-04', '2027-05-06', '2027-07-08', '2027-09-09', '2027-11-04'],
};

export const policyMeetings = {
    US: {
        label: 'FOMC', source: 'Federal Reserve', url: FOMC_URL,
        dates: Object.values(FOMC_DECISION_SCHEDULE).flat(),
        // Status at publication, not evidence of subsequent meeting confirmation.
        tentativeDates: FOMC_DECISION_SCHEDULE[2027],
    },
    MY: { label: 'MPC', source: 'Bank Negara Malaysia', url: BNM_URL, dates: Object.values(BNM_MPC_SCHEDULE).flat(), tentativeDates: [] as readonly string[] },
};
