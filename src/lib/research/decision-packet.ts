import { personalReviewDate } from './review-lifecycle';
import type { SignalConfig } from '../signal-config';
import type { MarketReplaySnapshot } from '../types/market-replay';
import type { InvestmentChecklist, ResearchRecord } from '../types/research';
import type { ResearchSnapshot } from '../types/research-snapshot';
import { entryGuardrailDistances, positionPlanPriceContext } from './financial-display';
import { normalizeResearchListingSymbol, researchListingKey } from './listing-identity';
import { researchPriceCurrency } from './price-format';
import { evaluateResearchValuationPlan, researchValuationSensitivity, type ResearchValuationPlan } from './research-valuation-plan';

export type DecisionPacket = {
    readonly title: string;
    readonly filename: string;
    readonly generatedAt: string;
    readonly marketSnapshotDate: string | null;
    readonly markdown: string;
};

export type ResearchDecisionPacket = DecisionPacket & { readonly recordRevision: number };
export type DecisionPacketValuation = ResearchValuationPlan | 'assignment-required' | 'read-failed';
type PacketResearchSnapshot = Pick<ResearchSnapshot, 'market' | 'symbol' | 'quote' | 'fetchedAt' | 'sources'>;

const checklistLabels: Readonly<Record<keyof InvestmentChecklist, string>> = {
    understandBusiness: 'Understand the business',
    revenueGrowingOrStable: 'Revenue is growing or stable',
    marginsHealthyOrImproving: 'Margins are healthy or improving',
    debtManageable: 'Debt is manageable',
    freeCashFlowPositiveOrImproving: 'Free cash flow is positive or improving',
    valuationReasonable: 'Valuation is reasonable',
    catalystOrCompoundingReason: 'Catalyst or compounding reason exists',
    downsideAcceptable: 'Downside is acceptable',
    betterThanCashOrIndex: 'Better than cash or the benchmark',
};

const singleLine = (value: string): string => value.replace(/\s+/g, ' ').trim();
const valueOrMissing = (value: string): string => singleLine(value) || 'Not recorded.';
const valueOrUnavailable = (value: number | null, suffix = ''): string =>
    value === null || !Number.isFinite(value) ? 'Not recorded.' : `${value}${suffix}`;
const markdownUrl = (value: string): string => value.replace(/\)/g, '%29');
const filenamePart = (value: string): string => value.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'research';
const positive = (value: number | null): number | null =>
    value !== null && Number.isFinite(value) && value > 0 ? value : null;
const signedPercent = (value: number): string => `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
const axisNumber = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 15, useGrouping: false });

function positionDistanceLines(record: ResearchRecord, snapshot: PacketResearchSnapshot | null): readonly string[] {
    const plan = record.positionPlan;
    const context = positionPlanPriceContext(plan, snapshot?.quote);
    const currency = researchPriceCurrency(plan.currency);
    const entry = currency ? positive(plan.plannedEntryPrice) : null;
    const stop = currency ? positive(plan.invalidationPrice) : null;
    const cost = currency ? positive(plan.averageCost) : null;
    const guardrail = entryGuardrailDistances(entry, context?.currentPrice ?? null, null, stop, cost);
    const distance = (label: string, value: number | null) => value !== null && Number.isFinite(value)
        ? [`- ${label}: ${signedPercent(value)}`]
        : [];

    return [
        '## Position plan and entry guardrail distances',
        '',
        `- Target source: Saved position plan (record updated ${record.updatedAt}).`,
        ...(context && snapshot ? [
            `- Quote used: ${context.currentPrice} ${context.currency} per share`,
            `- Quote source: ${snapshot.sources.includes('Yahoo Finance') ? 'Yahoo Finance' : 'Research snapshot'}`,
            `- Quote observed: ${snapshot.quote.observedAt ?? 'Not recorded.'}`,
            `- Research snapshot fetched: ${snapshot.fetchedAt}`,
            ...distance('Planned entry vs. quote (% of quote)', context.distances.plannedEntryPercent),
            ...distance('Average cost vs. quote (% of quote)', context.distances.averageCostPercent),
            ...distance('Invalidation vs. quote (% of quote)', context.distances.invalidationPercent),
        ] : ['- Quote distances unavailable. A positive quote and saved plan prices in the same known currency are required.']),
        ...distance('Quote vs. saved entry target (% of entry)', guardrail.quoteToTargetPercent),
        ...distance('Saved entry target to invalidation (% of entry)', guardrail.invalidationBufferPercent),
        ...distance('Saved entry target vs. average cost (% of cost)', guardrail.targetToCostPercent),
        ...(guardrail.invalidationBufferPercent === null && guardrail.targetToCostPercent === null
            ? ['- Saved target distances require a positive entry and a positive invalidation or average cost in a known plan currency.']
            : []),
    ];
}

function valuationLines(valuation: DecisionPacketValuation): readonly string[] {
    const heading = ['## Base valuation sensitivity', ''];
    if (valuation === 'assignment-required') {
        return [...heading, 'Assign the saved valuation assumptions to a market to include them in a packet.'];
    }
    if (valuation === 'read-failed') {
        return [...heading, 'Saved valuation assumptions could not be loaded when this packet was generated.'];
    }
    if (valuation.assumptionsStatus !== 'authored') {
        return [...heading, 'No saved valuation assumptions for this listing.'];
    }
    const { epsProvenance: eps } = valuation;
    const sensitivity = researchValuationSensitivity(evaluateResearchValuationPlan(valuation, null), 'base');
    return [
        ...heading,
        '- Assumptions source: Saved valuation plan',
        `- Valuation plan updated: ${valuation.updatedAt}`,
        `- Starting EPS: ${valueOrUnavailable(valuation.currentEps, eps.currency ? ` ${eps.currency} per share` : ' per share (currency not recorded)')}`,
        `- EPS source: ${valueOrMissing(eps.source ?? '')}`,
        `- EPS reporting basis: ${valueOrMissing(eps.basis ?? '')}`,
        `- EPS reporting period: ${valueOrMissing(eps.period ?? '')}`,
        `- EPS currency: ${valueOrMissing(eps.currency ?? '')}`,
        `- EPS captured: ${valueOrMissing(eps.capturedAt ?? '')}`,
        `- Forecast horizon: ${valuation.years} years`,
        `- Annual discount rate: ${valuation.annualDiscountRatePct}%`,
        '',
        ...(sensitivity ? [
            `Present value per share (${eps.currency ?? 'currency not recorded'}).`,
            '',
            `| EPS growth | ${sensitivity.terminalPes.map(pe => `P/E ${axisNumber.format(pe)}×`).join(' | ')} |`,
            '| ---: | ---: | ---: | ---: |',
            ...sensitivity.rows.map(({ epsCagrPct, values }) => `| ${axisNumber.format(epsCagrPct)}% | ${values.map(value =>
                value !== null && Number.isFinite(value) ? value.toFixed(value > 0 && value < 1 ? 6 : 2) : 'Unavailable').join(' | ')} |`),
        ] : ['Valuation sensitivity unavailable. A valid saved starting EPS is required.']),
    ];
}

export function changedDecisionPacketSections(previous: DecisionPacket, current: DecisionPacket) {
    const sections = (packet: DecisionPacket) => new Map(packet.markdown.split(/^## /m).slice(1).map(section => {
        const end = section.indexOf('\n');
        const title = section.slice(0, end).replace(/^Checklist \(\d+\/\d+\)$/, 'Checklist');
        const content = section.slice(end + 1).replace(/^- Generated: .*\n/m, '').trim();
        return [title, content];
    }));
    const before = sections(previous);
    const after = sections(current);
    return [...new Set([...after.keys(), ...before.keys()])].flatMap(title => {
        const oldContent = before.get(title) ?? null;
        const newContent = after.get(title) ?? null;
        return oldContent === newContent ? [] : [{ title, previous: oldContent, current: newContent }];
    });
}

type MarketContextOptions = Pick<SignalConfig, 'mode' | 'enableSocial'>;

const marketContextLines = (snapshot: MarketReplaySnapshot | null, options?: MarketContextOptions): readonly string[] => {
    if (!snapshot) {
        return [
            '## Market context',
            '',
            'No full observed market snapshot was available when this packet was generated.',
        ];
    }
    return [
        '## Market context',
        '',
        `- Snapshot date: ${snapshot.summary.date}`,
        ...(options ? [`- Scoring mode: ${options.mode}`, `- Social data: ${options.enableSocial ? 'Included' : 'Excluded'}`] : []),
        `- Stored posture: ${snapshot.summary.tier}`,
        `- Composite score: ${snapshot.summary.score}`,
        `- Evidence agreement: ${snapshot.agreementPercent}%`,
        `- Majority signal: ${snapshot.majoritySignal}`,
        `- Confidence: ${snapshot.confidenceLevel}`,
        `- Snapshot origin: ${snapshot.summary.origin}`,
        `- Model version: ${String(snapshot.metadata.scoring_model_version ?? 'Unavailable')}`,
        `- Stored limitation: ${String(snapshot.interpretationContext.limitation ?? 'No limitation text was stored.')}`,
    ];
};

type DecisionPacketInput<Record> = {
    readonly record: Record;
    readonly generatedAt: string;
    readonly marketContext: MarketReplaySnapshot | null;
    readonly marketContextOptions?: MarketContextOptions;
};

export const buildGuestDecisionPacket = ({
    record,
    generatedAt,
    marketContext,
    marketContextOptions,
}: DecisionPacketInput<Pick<ResearchRecord, 'symbol' | 'market' | 'companyName' | 'notes'>>): DecisionPacket => {
    const title = `${record.symbol} guest decision packet`;
    const note = record.notes.trim() ? record.notes.split(/\r?\n/).map(line => `    ${line}`) : ['No note saved.'];
    return {
        title,
        filename: `${filenamePart(record.symbol)}-guest-decision-packet-${filenamePart(generatedAt.slice(0, 10))}.md`,
        generatedAt,
        marketSnapshotDate: marketContext?.summary.date ?? null,
        markdown: [
            `# ${title}`,
            '',
            `> Browser-local guest research generated ${generatedAt}.`,
            '',
            '## Record metadata',
            '',
            `- Company: ${valueOrMissing(record.companyName)}`,
            `- Market: ${record.market}`,
            '',
            '## Saved note',
            '',
            ...note,
            '',
            ...marketContextLines(marketContext, marketContextOptions),
            '',
        ].join('\n'),
    };
};

export const buildResearchDecisionPacket = ({
    record,
    generatedAt,
    marketContext,
    marketContextOptions,
    snapshot,
    valuationPlan,
}: DecisionPacketInput<ResearchRecord> & {
    readonly snapshot?: PacketResearchSnapshot | null;
    readonly valuationPlan?: DecisionPacketValuation;
}): ResearchDecisionPacket => {
    const matchingSnapshot = snapshot && researchListingKey(snapshot.market, snapshot.symbol) === researchListingKey(record.market, record.symbol)
        ? snapshot : null;
    const valuation = valuationPlan && typeof valuationPlan === 'object' && valuationPlan.ticker !== normalizeResearchListingSymbol(record.symbol)
        ? 'read-failed' : valuationPlan;
    const evidence = record.acceptedEvidence.flatMap((item) => item.sources.map((source) => ({
        item,
        source,
    })));
    const checklist = Object.entries(record.checklist) as [keyof InvestmentChecklist, boolean][];
    const completedChecklist = checklist.filter(([, complete]) => complete).length;
    const position = record.positionPlan;
    const citations = record.documentEvidence.citations;
    const lines = [
        `# ${record.symbol} decision packet`,
        '',
        `> Frozen point-in-time research record generated ${generatedAt}. Saved research revision ${record.revision}.`,
        '',
        '## Record metadata',
        '',
        `- Company: ${valueOrMissing(record.companyName)}`,
        `- Market: ${record.market}`,
        `- Status: ${record.status}`,
        `- Position: ${record.positionState}`,
        `- Last reviewed: ${personalReviewDate(record) ?? 'No personal review recorded'}`,
        `- Saved record updated: ${record.updatedAt}`,
        `- Generated: ${generatedAt}`,
        '',
        ...marketContextLines(marketContext, marketContextOptions),
        '',
        '## Decision',
        '',
        `- Decision: ${record.decisionJournal.decision}`,
        `- Confidence: ${record.decisionJournal.confidence}`,
        `- Thesis strength: ${record.thesisStrength}`,
        `- Valuation state: ${record.valuationState}`,
        `- In saved buy zone: ${record.inBuyZone ? 'Yes' : 'No'}`,
        `- Observed price: ${valueOrUnavailable(record.decisionJournal.observedPrice, ` ${record.decisionJournal.observedCurrency ?? '(currency unavailable)'}`)}`,
        `- Next review: ${record.decisionJournal.nextReviewAt ?? 'Not scheduled'}`,
        `- Prior decision outcome: ${record.decisionJournal.priorReviewId ? record.decisionJournal.priorOutcome : 'No linked prior review'}`,
        `- Outcome note: ${valueOrMissing(record.decisionJournal.outcomeNote)}`,
        '',
        '## Thesis',
        '',
        `- Why interested: ${valueOrMissing(record.whyInterested)}`,
        `- Bull case: ${valueOrMissing(record.bullCase)}`,
        `- Bear case: ${valueOrMissing(record.bearCase)}`,
        `- Buy trigger: ${valueOrMissing(record.buyTrigger)}`,
        `- Sell trigger: ${valueOrMissing(record.sellTrigger)}`,
        `- Thesis break: ${valueOrMissing(record.thesisBreak)}`,
        `- Notes: ${valueOrMissing(record.notes)}`,
        '',
        '## Position plan',
        '',
        `- Planned allocation: ${valueOrUnavailable(position.plannedAllocationPercent, '%')}`,
        `- Average cost: ${valueOrUnavailable(position.averageCost)}`,
        `- Planned entry price: ${valueOrUnavailable(position.plannedEntryPrice)}`,
        `- Invalidation price: ${valueOrUnavailable(position.invalidationPrice)}`,
        `- Price currency: ${position.currency || 'Not recorded.'}`,
        '',
        ...(snapshot === undefined ? [] : [...positionDistanceLines(record, matchingSnapshot), '']),
        ...(valuation === undefined ? [] : [...valuationLines(valuation), '']),
        `## Checklist (${completedChecklist}/${checklist.length})`,
        '',
        ...checklist.map(([key, complete]) => `- [${complete ? 'x' : ' '}] ${checklistLabels[key]}`),
        '',
        '## Accepted evidence',
        '',
        ...(evidence.length > 0 ? evidence.map(({ item, source }) =>
            `- ${valueOrMissing(item.title)}: ${valueOrMissing(source.label)} = ${valueOrMissing(source.value)} — [${valueOrMissing(source.source)}](${markdownUrl(source.sourceUrl)})${source.reportingPeriod ? `, period ${source.reportingPeriod}` : ''}`,
        ) : ['No accepted evidence was saved with this record.']),
        ...(citations.length > 0 ? ['', '## Cited documents', '', ...citations.map(citation =>
            `- ${valueOrMissing(citation.title)} — [${valueOrMissing(citation.providerLabel)}](${markdownUrl(citation.sourceUrl)}), published ${citation.publicationDate}${citation.location ? `, ${singleLine(citation.location)}` : ''}`,
        )] : []),
        '',
        '## Review history',
        '',
        `- Saved review snapshots: ${record.reviewHistory.length}`,
        ...record.reviewHistory.slice(0, 5).map((review) =>
            `- ${review.reviewedAt}: ${review.decisionJournal.decision} (${review.decisionJournal.confidence} confidence), thesis ${review.thesisStrength}`,
        ),
        '',
        '## Limitations and decision boundary',
        '',
        '- This packet freezes saved research state and any available valuation plan, listing quote and observed Market Pulse snapshot. It does not refresh after generation.',
        '- Market posture is context, not a ticker-level buy or sell instruction.',
        '- Missing fields and missing accepted evidence remain explicitly unavailable; they are not inferred.',
        '- Prices, fundamentals, and market conditions can change after the timestamps above.',
        '- This is a research record, not financial advice or a prediction of future returns.',
        '',
    ];
    const date = generatedAt.slice(0, 10);
    return {
        title: `${record.symbol} decision packet`,
        filename: `${filenamePart(record.symbol)}-decision-packet-${filenamePart(date)}.md`,
        generatedAt,
        recordRevision: record.revision,
        marketSnapshotDate: marketContext?.summary.date ?? null,
        markdown: lines.join('\n'),
    };
};
