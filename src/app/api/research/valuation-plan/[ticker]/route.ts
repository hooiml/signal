import { NextResponse } from 'next/server';
import { requireOwnerAccess } from '@/lib/owner-access';
import { assignStoredResearchValuationPlan, getStoredResearchValuationPlan, saveStoredResearchValuationPlan, ValuationConflictError, ValuationInputError } from '@/lib/research/research-valuation-plan-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ ticker: string }> };

const requestMarket = (request: Request) => {
    const values = new URL(request.url).searchParams.getAll('market');
    if (!values.length) return undefined;
    if (values.length === 1 && (values[0] === 'US' || values[0] === 'MY')) return values[0];
    throw new ValuationInputError('Supply one market, US or MY.');
};

const failure = (error: unknown) => {
    if (error instanceof ValuationConflictError) return NextResponse.json({
        success: false, error: error.message,
        ...(error.pendingPlan ? { code: 'VALUATION_ASSIGNMENT_REQUIRED', data: error.pendingPlan } : {}),
    }, { status: 409 });
    if (error instanceof ValuationInputError || error instanceof SyntaxError) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: 'Valuation plan storage is unavailable.' }, { status: 500 });
};

export const GET = async (request: Request, context: RouteContext) => {
    const denied = await requireOwnerAccess(request);
    if (denied) return denied;
    try {
        const { ticker } = await context.params;
        const plan = await getStoredResearchValuationPlan(ticker, requestMarket(request));
        return NextResponse.json({ success: true, data: plan });
    } catch (error) {
        return failure(error);
    }
};

export const POST = async (request: Request, context: RouteContext) => {
    const denied = await requireOwnerAccess(request);
    if (denied) return denied;
    try {
        const { ticker } = await context.params;
        const market = requestMarket(request);
        const payload = await request.json();
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new ValuationInputError('Invalid valuation plan.');
        if ('assignLegacy' in payload) {
            if (payload.assignLegacy !== true || Object.keys(payload).length !== 1 || !market) {
                throw new ValuationInputError('Choose a market and assign the saved assumptions before editing.');
            }
            const plan = await assignStoredResearchValuationPlan(ticker, market);
            return NextResponse.json({ success: true, data: plan });
        }
        if (('market' in payload && payload.market !== market) ||
            ('ticker' in payload && (typeof payload.ticker !== 'string' || payload.ticker.trim().toUpperCase() !== ticker.trim().toUpperCase()))) {
            throw new ValuationInputError('The valuation plan must match the requested listing.');
        }
        const plan = await saveStoredResearchValuationPlan({ ...payload, ticker, updatedAt: new Date().toISOString() }, market);
        return NextResponse.json({ success: true, data: plan });
    } catch (error) {
        return failure(error);
    }
};
