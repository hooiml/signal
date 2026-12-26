export const ideaQuestions = {
    emerging: 'Is the price trend broadening?',
    quality: 'Did cash flow keep up with earnings?',
    improving: 'Did business results improve too?',
};

export type Idea = keyof typeof ideaQuestions;

// A URL may select a question. Company evidence always comes from the matching snapshot.
export function selectedResearchIdea(params: Pick<URLSearchParams, 'getAll'>, listing: { market: string; symbol: string }): Idea | null {
    const single = (name: string) => {
        const values = params.getAll(name);
        return values.length === 1 ? values[0] : null;
    };
    const scanMarket = single('scanMarket');
    if (listing.market !== 'US' || single('view') !== 'research' || single('market') !== 'US'
        || single('ticker') !== listing.symbol || single('scanRow') !== listing.symbol
        || single('fromScan') !== 'trending' || (scanMarket !== 'US' && scanMarket !== 'MY')) return null;
    const idea = single('idea');
    return idea === 'emerging' || idea === 'quality' || idea === 'improving' ? idea : null;
}
