// Maintained calendar dates only. Verify against the linked central bank calendars before extending.
export const FOMC_URL = 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm';
export const BNM_URL = 'https://www.bnm.gov.my/en/our-roles/monetary-stability/monetary-policy-committee/mpc-meeting-calendar/';
export const BNM_MPC_SCHEDULE: Readonly<Record<number, readonly string[]>> = {
    2026: ['2026-01-22', '2026-03-05', '2026-05-07', '2026-07-09', '2026-09-03', '2026-11-05'],
};

export const policyMeetings = {
    US: {
        label: 'FOMC', source: 'Federal Reserve', url: FOMC_URL,
        dates: ['2026-01-28', '2026-03-18', '2026-04-29', '2026-06-17', '2026-07-29', '2026-09-16', '2026-10-28', '2026-12-09'],
    },
    MY: { label: 'MPC', source: 'Bank Negara Malaysia', url: BNM_URL, dates: BNM_MPC_SCHEDULE[2026] },
};
