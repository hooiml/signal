import { parser } from 'sax';
import { parseMarketReportDate } from '../market-observation-date';
import { secClassIssuers, type SecClassSymbol, type SecShareProvenance } from '../types/research-snapshot';
import { type fetchSecFundamentals, getConfiguredSecHeaders } from './sec-edgar';
import { buildOfficialSecFilingUrl } from './sec-filings';

type Fundamentals = Awaited<ReturnType<typeof fetchSecFundamentals>>;
type Request = (url: string, options: RequestInit) => Promise<Response>;
type Filing = { symbol: SecClassSymbol; form: string; accession: string; filedDate: string; period: string; sourceUrl: string };
type Recovery = { count: number; provenance: SecShareProvenance };
const common = 'dei:EntityCommonStockSharesOutstanding';
const converted = 'v:SharesOutstandingAsConvertedBasis';
const maxAge = 150 * 86_400_000;
const maxBytes = 5_000_000;

function check(valid: unknown): asserts valid {
    if (!valid) throw new Error('Unsupported SEC class-share evidence.');
}

const record = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

function latestFiling(data: unknown, symbol: SecClassSymbol, today: string): Filing {
    const cik = secClassIssuers[symbol];
    check(record(data) && data.cik === cik && Array.isArray(data.tickers) && data.tickers.includes(symbol)
        && record(data.filings) && record(data.filings.recent));
    const { form, accessionNumber, filingDate, reportDate, primaryDocument, isInlineXBRL } = data.filings.recent;
    check(Array.isArray(form) && form.length <= 2_000 && form.every(item => typeof item === 'string' && item.trim() === item)
        && Array.isArray(accessionNumber) && Array.isArray(filingDate) && Array.isArray(reportDate)
        && Array.isArray(primaryDocument) && Array.isArray(isInlineXBRL)
        && [accessionNumber, filingDate, reportDate, primaryDocument, isInlineXBRL].every(items => items.length === form.length));
    // Do not skip a newer amendment or malformed filing to find a usable older count.
    const i = form.findIndex(item => /^10-[QK]/.test(item));
    check(i >= 0 && ['10-Q', '10-K'].includes(form[i]) && isInlineXBRL[i] === 1);
    const filedDate = parseMarketReportDate(filingDate[i], today);
    const period = filedDate && parseMarketReportDate(reportDate[i], filedDate);
    check(period && filedDate && Date.parse(today) - Date.parse(period) <= maxAge
        && typeof accessionNumber[i] === 'string' && primaryDocument[i] === `${symbol.toLowerCase()}-${period.replaceAll('-', '')}.htm`
        && !form.some((item, j) => j !== i && /^10-[QK]/.test(item)
            && (!parseMarketReportDate(filingDate[j], today) || filingDate[j] >= filedDate)));
    return { symbol, form: form[i], accession: accessionNumber[i], period, filedDate,
        sourceUrl: buildOfficialSecFilingUrl(cik, accessionNumber[i], primaryDocument[i]) };
}

type Element = { tag: string; attrs: Record<string, string>; text: string; children: Element[] };

// Keep only the small XML subtrees needed for context and unit checks. Read the
// whole bounded filing so a duplicate or an additional class cannot be missed.
function readInline(xml: string, filing: Filing) {
    const sax = parser(true, { xmlns: true, position: false });
    const ids = new Set<string>();
    const resources = new Map<string, Element>();
    const stack: Element[] = [];
    const facts: Element[] = [];
    const names = ['dei:EntityCentralIndexKey', 'dei:DocumentType', 'dei:DocumentPeriodEndDate', 'dei:TradingSymbol',
        'dei:AmendmentFlag', filing.symbol === 'V' ? converted : common];
    const attrs = new Map<string, string>();
    let depth = 0;
    let elements = 0;
    sax.ondoctype = sax.onopencdata = sax.onsgmldeclaration = () => check(false);
    sax.onerror = error => { throw error; };
    sax.onattribute = ({ name, value }) => {
        check(!attrs.has(name) && attrs.size < 100 && (depth === 0 || !name.startsWith('xmlns')));
        attrs.set(name, value);
    };
    sax.onopentag = ({ name }) => {
        check(++depth <= 100 && ++elements <= 100_000);
        if (depth === 1) {
            check(elements === 1 && name === 'html' && attrs.get('xmlns:ix') === 'http://www.xbrl.org/2013/inlineXBRL'
                && attrs.get('xmlns:xbrli') === 'http://www.xbrl.org/2003/instance'
                && attrs.get('xmlns:xbrldi') === 'http://xbrl.org/2006/xbrldi'
                && attrs.get('xmlns:ixt') === 'http://www.xbrl.org/inlineXBRL/transformation/2020-02-12'
                && /^http:\/\/xbrl\.sec\.gov\/dei\/20\d\d$/.test(attrs.get('xmlns:dei') ?? '')
                && /^http:\/\/fasb\.org\/us-gaap\/20\d\d$/.test(attrs.get('xmlns:us-gaap') ?? '')
                && (filing.symbol !== 'V' || attrs.get('xmlns:v') === `http://wwww.visa.com/${filing.period.replaceAll('-', '')}`));
        }
        const id = attrs.get('id');
        if (id !== undefined) {
            check(id && !ids.has(id));
            ids.add(id);
        }
        const resource = name === 'xbrli:context' || name === 'xbrli:unit';
        const concept = attrs.get('name') ?? '';
        const fact = names.includes(concept);
        if (concept.endsWith(filing.symbol === 'V' ? ':SharesOutstandingAsConvertedBasis' : ':EntityCommonStockSharesOutstanding')) check(fact);
        if (resource || fact || stack.length) {
            const node = { tag: name, attrs: Object.fromEntries(attrs), text: '', children: [] };
            if (resource) {
                check(id && !stack.length && resources.size < 3_000);
                resources.set(id, node);
            } else if (fact) {
                check(!stack.length && facts.length < 100);
                facts.push(node);
            } else stack.at(-1)?.children.push(node);
            stack.push(node);
        }
        attrs.clear();
    };
    sax.ontext = text => {
        const node = stack.at(-1);
        if (node) node.text += text;
    };
    sax.onclosetag = () => {
        depth--;
        const node = stack.pop();
        if (node && stack.length) stack[stack.length - 1].text += node.text;
    };
    for (let offset = 0; offset < xml.length; offset += 32_768) sax.write(xml.slice(offset, offset + 32_768));
    sax.close();
    check(!depth && elements);
    const values = (name: string) => facts.filter(node => node.attrs.name === name);
    const identity = (name: string, expected: string) => {
        const rows = values(name);
        check(rows.length === 1 && rows[0].tag === 'ix:nonNumeric' && rows[0].text.trim().replace(/\s+/g, ' ') === expected);
    };
    identity('dei:EntityCentralIndexKey', secClassIssuers[filing.symbol]);
    identity('dei:DocumentType', filing.form);
    identity('dei:AmendmentFlag', 'FALSE');
    identity('dei:DocumentPeriodEndDate', new Date(filing.period).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' }));
    check(values('dei:TradingSymbol').some(node => node.tag === 'ix:nonNumeric' && node.text === filing.symbol));
    return { resources, rows: values(filing.symbol === 'V' ? converted : common) };
}

function children(node: Element | undefined, ...tags: string[]) {
    check(node && node.children.length === tags.length && tags.every((tag, i) => node.children[i].tag === tag));
    return node.children;
}

const visaMembers = ['us-gaap:CommonClassAMember', 'us-gaap:CommonClassCMember',
    'v:CommonClassB1Member', 'v:CommonClassB2Member', 'v:CommonClassB3Member',
    'us-gaap:SeriesAPreferredStockMember', 'us-gaap:SeriesBPreferredStockMember', 'us-gaap:SeriesCPreferredStockMember'];

function extractShares(xml: string, filing: Filing): Recovery {
    const { symbol, period, ...origin } = filing;
    const { resources, rows } = readInline(xml, filing);
    const amounts = new Map<string, number>();
    let reportingDate = '';
    for (const { tag, attrs, text, children: nested } of rows) {
        const context = resources.get(attrs.contextRef);
        const unit = resources.get(attrs.unitRef);
        check(tag === 'ix:nonFraction' && !nested.length && context?.tag === 'xbrli:context' && unit?.tag === 'xbrli:unit');
        const [measure] = children(unit, 'xbrli:measure');
        const [entity, instantPeriod] = children(context, 'xbrli:entity', 'xbrli:period');
        const [instant] = children(instantPeriod, 'xbrli:instant');
        const date = parseMarketReportDate(instant.text, filing.filedDate);
        check(date && !instant.children.length && measure.text === 'xbrli:shares' && !measure.children.length);
        if (symbol === 'V' && date < period) continue; // Prior-year comparatives.
        check(date >= period && (symbol !== 'V' || date === period) && (!reportingDate || reportingDate === date));
        reportingDate = date;
        const [identifier, segment] = entity.children.length === 1 ? children(entity, 'xbrli:identifier')
            : children(entity, 'xbrli:identifier', 'xbrli:segment');
        check(identifier.attrs.scheme === 'http://www.sec.gov/CIK' && identifier.text === secClassIssuers[symbol] && !identifier.children.length);
        const member = segment && children(segment, 'xbrldi:explicitMember')[0];
        if (member) check(member.attrs.dimension === 'us-gaap:StatementClassOfStockAxis' && !member.children.length);
        const key = member?.text ?? '';
        check((!member || key) && !amounts.has(key) && Object.keys(attrs).every(attr =>
            ['id', 'contextRef', 'unitRef', 'name', 'format', 'scale', 'decimals'].includes(attr))
            && (attrs.format === 'ixt:num-dot-decimal' || (!('format' in attrs) && !text.includes(',')))
            && attrs.scale === (symbol === 'V' ? '6' : '0') && attrs.decimals === (symbol === 'V' ? '-6' : 'INF')
            && /^(?:[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(text));
        const amount = Number(text.replaceAll(',', ''));
        check(Number.isSafeInteger(amount));
        amounts.set(key, amount);
    }
    const base = { ...origin, reportingDate, source: 'SEC EDGAR', unit: 'shares' } as const;
    if (symbol === 'V') {
        const millions = amounts.get('');
        check(millions && amounts.size === visaMembers.length + 1 && visaMembers.every(member => amounts.has(member))
            && Number.isSafeInteger(millions * 1_000_000));
        // Note 15 uses unrounded inputs. The rounded rows can only check consistency
        // within half a million per row and total. Only the filed total enters valuation.
        const sum = visaMembers.reduce((total, member) => total + Number(amounts.get(member)), 0);
        check(Math.abs(sum - millions) <= (visaMembers.length + 1) / 2);
        return { count: millions * 1_000_000, provenance: { ...base, namespace: 'v', concept: 'SharesOutstandingAsConvertedBasis',
            basis: 'as-converted', inline: { symbol, millions } } };
    }
    const classA = amounts.get('us-gaap:CommonClassAMember');
    const classB = amounts.get('us-gaap:CommonClassBMember');
    check(amounts.size === 2 && classA && classB && Number.isSafeInteger(classA + classB));
    return { count: classA + classB, provenance: { ...base, namespace: 'dei', concept: 'EntityCommonStockSharesOutstanding',
        basis: 'outstanding', inline: { symbol, classA, classB } } };
}

async function readDocument(request: Request, url: string, limit: number, signal: AbortSignal) {
    const response = await request(url, { headers: { ...getConfiguredSecHeaders(), Accept: url.endsWith('.htm') ? 'text/html' : 'application/json' },
        cache: 'no-store', redirect: 'error', signal });
    const reader = response.body?.getReader();
    check(reader);
    try {
        check(response.status === 200 && Number(response.headers.get('content-length')) <= limit);
        const decoder = new TextDecoder('utf-8', { fatal: true });
        let result = '';
        let size = 0;
        for (;;) {
            const { value, done } = await reader.read();
            if (done) return result + decoder.decode();
            size += value.byteLength;
            check(size <= limit);
            result += decoder.decode(value, { stream: true });
        }
    } finally {
        void reader.cancel().catch(() => {});
    }
}

const pending = new Map<SecClassSymbol, Promise<Recovery | null>>();
async function load(symbol: SecClassSymbol, request: Request, today: string) {
    const signal = AbortSignal.timeout(5_000);
    const url = `https://data.sec.gov/submissions/CIK${secClassIssuers[symbol]}.json`;
    const filing = latestFiling(JSON.parse(await readDocument(request, url, 512_000, signal)), symbol, today);
    return extractShares(await readDocument(request, filing.sourceUrl, maxBytes, signal), filing);
}

// Called inside the shared six-hour normalized fundamentals cache. A failed
// recovery withholds stale shares without dropping the other SEC metrics.
export async function recoverClassShares(symbol: SecClassSymbol, facts: Fundamentals, request: Request): Promise<Fundamentals> {
    if (!Object.hasOwn(secClassIssuers, symbol)) return facts;
    const current = facts.metricProvenance.shares.secShare;
    const today = new Date().toISOString().slice(0, 10);
    if (current && facts.shares && parseMarketReportDate(current.filedDate, today)
        && Date.parse(today) - Date.parse(current.reportingDate) <= maxAge) return facts;
    const task = pending.get(symbol) ?? load(symbol, request, today).catch(() => null).finally(() => pending.delete(symbol));
    pending.set(symbol, task);
    const recovered = await task;
    const shares = recovered ? { currency: null, reportingPeriods: [recovered.provenance.reportingDate], secShare: recovered.provenance }
        : { currency: null, reportingPeriods: [] };
    return { ...facts, shares: recovered?.count ?? null, metricProvenance: { ...facts.metricProvenance, shares } };
}
