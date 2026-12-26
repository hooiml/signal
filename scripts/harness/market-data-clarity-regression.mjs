import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { SCORING_MODEL_VERSION, calculate as calculateBackfill, weightsFor as backfillWeightsFor } from '../backfill-signal-history.mjs';
import { marketRequestFixture } from './market-request-fixture.mjs';

const modules = new Map();
let rssItems = [];
let redditEntries = [];
function load(file) {
    const absolute = path.resolve(file);
    if (modules.has(absolute)) return modules.get(absolute).exports;
    const compiled = { exports: {} };
    modules.set(absolute, compiled);
    const require = id => {
        if (id === 'next/cache') return { unstable_cache: callback => callback };
        if (id === '@/lib/db') return { sql: async () => [] };
        if (id === './market-score-reconstruction') return { reconstructUsMarketScores: () => [] };
        if (id === './research/yahoo-research') return { fetchYahooResearchChart: async () => ({ points: [] }) };
        if (id === 'rss-parser') return class FixtureParser {
            constructor(options = {}) { this.options = options; }
            async parseURL(url) {
                if (url.includes('gl=MY')) {
                    assert.match(url, /when%3A1d/, 'MY RSS requests a bounded recent search.');
                    assert.equal(this.options.timeout, 8_000, 'The MY RSS request has a bounded provider timeout.');
                }
                return { items: rssItems };
            }
        };
        if (id === 'react' || id === 'react/jsx-runtime') return createRequire(absolute)(id);
        if (id.endsWith('.module.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) };
        assert.ok(id.startsWith('.') || id.startsWith('@/'), `Unexpected dependency: ${id}`);
        const resolved = id.startsWith('@/') ? path.resolve('src', id.slice(2)) : path.resolve(path.dirname(absolute), id);
        return load(`${resolved}${existsSync(`${resolved}.ts`) ? '.ts' : '.tsx'}`);
    };
    const code = ts.transpileModule(readFileSync(absolute, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
        fileName: absolute,
    }).outputText;
    const fixtureProcess = { env: { REDDIT_CLIENT_ID: 'fixture', REDDIT_CLIENT_SECRET: 'fixture', REDDIT_USER_AGENT: 'Fixture' } };
    const fixtureFetch = async url => {
        if (url === 'https://www.reddit.com/api/v1/access_token') return Response.json({ access_token: 'fixture', expires_in: 300 });
        assert.match(url, /^https:\/\/oauth\.reddit\.com\/r\/bursabets\/hot/);
        return Response.json({ data: { children: redditEntries.map(data => ({ data })) } });
    };
    new Function('require', 'module', 'exports', 'process', 'fetch', code)(require, compiled, compiled.exports, fixtureProcess, fixtureFetch);
    return compiled.exports;
}

const request = async (fixture, query) => {
    const response = await fixture.route.GET(fixture.request(query));
    const payload = await response.json();
    assert.equal(response.status, 200);
    fixture.parseSignal(payload, new URLSearchParams(query).get('market'), 'standard');
    return payload.data;
};

const malaysia = marketRequestFixture({ rawMarketData: {
    newsItems: [
        { title: 'Recent headline', source: 'Fixture', link: 'https://example.test/recent', pubDate: '2026-09-11T12:00:00.000Z' },
        { title: 'Older headline', source: 'Fixture', link: 'https://example.test/older', pubDate: '2026-09-01T00:00:00.000Z' },
        { title: 'Undated headline', source: 'Fixture', link: 'https://example.test/unknown' },
    ],
} });
const my = await request(malaysia, 'market=MY&enableSocial=true');
assert.equal(my.components.news.enabled, true, 'One dated headline within 24 hours activates MY news.');
assert.equal(my.metadata.source_availability.news.count, 3);
assert.equal(my.metadata.news_evidence.count, 3);
assert.equal(my.metadata.news_evidence.dated_count, 2);
assert.equal(my.metadata.news_evidence.unknown_date_count, 1);
assert.equal(my.metadata.news_evidence.within_24h_count, 1);
assert.equal(my.metadata.news_evidence.eligible_count, 1);
assert.equal(my.metadata.my_news_eligibility_version, 1);
assert.equal(my.metadata.source_availability.news.eligible_count, 1);
assert.notEqual(my.metadata.counterfactuals.source_toggle.with_source_score, null, 'Fresh eligible MY evidence supports a source-toggle comparison.');
assert.equal(my.metadata.news_evidence.newest_published_at, '2026-09-11T12:00:00.000Z');
assert.equal(my.metadata.news_evidence.oldest_published_at, '2026-09-01T00:00:00.000Z');

const { normalizeNewsItems, fetchMarketNews } = load('src/lib/rss-feeds.ts');
const feedNow = Date.now();
const feedRows = Array.from({ length: 14 }, (_, index) => ({
    title: `Recent headline ${index}`,
    link: `https://example.test/${index}`,
    pubDate: new Date(feedNow - 60_000 - index * 60_000).toISOString(),
}));
feedRows.unshift({ title: 'Malformed duplicate', link: 'https://example.test/0', pubDate: 'not a date' });
feedRows.push({ title: 'Future headline', link: 'https://example.test/future', pubDate: new Date(feedNow + 60 * 60_000).toISOString() });
feedRows.push({ title: '   ', link: 'https://example.test/empty', pubDate: new Date(feedNow - 2 * 60 * 60_000).toISOString() });
const normalized = normalizeNewsItems(feedRows);
assert.equal(normalized.length, 12, 'The cap is applied after duplicate removal and publication-date ordering.');
assert.equal(normalized[0].title, 'Recent headline 0', 'The newest validated item survives a full feed page.');
assert.equal(normalized.some(item => item.title === 'Malformed duplicate'), false, 'A valid duplicate replaces an invalid-date copy.');
assert.equal(normalized.some(item => item.title === 'Future headline'), false, 'Future-dated results cannot take capacity from recent dated headlines.');
const freshDuplicate = { title: 'Duplicate syndicated headline', link: 'https://example.test/duplicate', pubDate: new Date(feedNow - 60_000).toISOString() };
const futureDuplicate = { ...freshDuplicate, pubDate: new Date(feedNow + 60_000).toISOString() };
for (const duplicateOrder of [[freshDuplicate, futureDuplicate], [futureDuplicate, freshDuplicate]]) {
    const selected = normalizeNewsItems(duplicateOrder, 12, feedNow);
    assert.equal(selected.length, 1);
    assert.equal(selected[0].pubDate, freshDuplicate.pubDate, 'A valid nonfuture duplicate wins independent of input order.');
}
rssItems = feedRows;
const rss = await fetchMarketNews('MY');
assert.equal(rss.length, 12);
assert.equal(rss[0].title, 'Recent headline 0');
const usFeed = await fetchMarketNews('US', 'sentiment');
assert.equal(usFeed.filter(item => item.title.startsWith('Recent headline')).length, 14,
    'All three US feeds are merged without per-feed or global truncation and syndicated duplicates count once.');
assert.equal((await fetchMarketNews('US')).length, 11, 'Legacy previews keep the first 12 per feed, including a duplicate.');
assert.equal((await fetchMarketNews('MY', 'sentiment')).length, 12, 'Malaysia retains its cap.');

const eligibility = load('src/lib/source-indicator.ts');
const now = Date.parse('2026-09-12T00:00:00.000Z');
const { fetchSubredditPosts } = load('src/lib/reddit.ts');
redditEntries = [
    null, { title: 42 }, { title: 'Invalid', selftext: {} },
    { title: 'Fresh', created_utc: (now - 3_600_000) / 1000 },
    { title: 'Missing' },
    { title: 'Malformed', created_utc: String(now / 1000) },
    { title: 'Zero', created_utc: 0 },
];
const adapterPosts = await fetchSubredditPosts('bursabets');
assert.deepEqual(adapterPosts.map(post => post.created_utc), [(now - 3_600_000) / 1000, null, null, null],
    'Missing or invalid provider clocks stay undated through the Reddit adapter.');
const mixedEvidence = eligibility.getEligibleMyEvidence([
    { pubDate: '2026-09-11T23:00:00.000Z' },
    { pubDate: '2026-09-10T22:00:00.000Z' },
    { pubDate: '' },
    { pubDate: 'not a date' },
    { pubDate: '2026-09-12T00:01:00.000Z' },
], [
    { created_utc: (now - 60 * 60_000) / 1000 },
    { created_utc: (now - 25 * 60 * 60_000) / 1000 },
    { created_utc: (now + 60_000) / 1000 },
], now);
assert.equal(mixedEvidence.news.length, 1, 'Only valid, nonfuture news published within 24 hours is eligible.');
assert.equal(mixedEvidence.reddit.length, 1, 'Only nonfuture Reddit posts created within 24 hours are eligible.');

const staleFixture = marketRequestFixture({ rawMarketData: { newsItems: [
    { title: 'Old profit headline', source: 'Fixture', link: 'https://example.test/old', pubDate: '2026-09-10T22:00:00.000Z' },
    { title: 'Undated strong headline', source: 'Fixture', link: 'https://example.test/unknown' },
    { title: 'Future growth headline', source: 'Fixture', link: 'https://example.test/future', pubDate: '2026-09-12T00:01:00.000Z' },
    { title: 'Malformed profit date', source: 'Fixture', link: 'https://example.test/invalid', pubDate: 'not a date' },
] } });
const staleOnly = await request(staleFixture, 'market=MY&enableSocial=true');
assert.equal(staleOnly.components.news?.enabled ?? false, false, 'Stale, undated, invalid and future-only headlines do not activate MY news.');
assert.equal(staleOnly.metadata.news_evidence.eligible_count, 0);
assert.equal(staleOnly.metadata.news_evidence.future_date_count, 1);
assert.equal(staleOnly.metadata.source_availability.news.status, 'no-fresh-evidence');
assert.equal(staleOnly.metadata.news_evidence.evaluated_at, '2026-09-12T00:00:00.000Z');
assert.equal(staleOnly.metadata.counterfactuals.source_toggle.with_source_score, null, 'Stale-only MY evidence cannot produce a source-toggle comparison.');
assert.match(staleOnly.metadata.counterfactuals.source_toggle.unavailable_reason, /eligible.*24 hours/i);
assert.ok(staleOnly.metadata.articles.some(item => item.title === 'Undated strong headline'), 'An undated article can remain context without contributing to score.');
const snapshotWrite = staleFixture.calls.find(call => call.query.startsWith('INSERT INTO signal_snapshots'));
const storedMetadata = snapshotWrite.values.flatMap(value => {
    if (typeof value !== 'string') return [];
    try { return [JSON.parse(value)]; } catch { return []; }
}).find(value => value?.my_news_eligibility_version === 1);
assert.ok(storedMetadata, 'New MY snapshots record the news eligibility version without rewriting earlier rows.');

const noResults = await request(marketRequestFixture({ rawMarketData: { newsItems: [] } }), 'market=MY&enableSocial=true');
assert.equal(noResults.metadata.source_availability.news.status, 'no-results', 'No returned news or Reddit is distinct from returned but ineligible evidence.');

const { isStoredSnapshotValidationEligible } = load('src/lib/market-calibration-service.ts');
assert.equal(isStoredSnapshotValidationEligible('MY', { scoring_model_version: '2.2.0' }), false, 'News-enabled MY snapshots without eligibility metadata cannot enter current validation.');
assert.equal(isStoredSnapshotValidationEligible('MY', { scoring_model_version: '2.2.0', my_news_eligibility_version: 1 }), true, 'Current v2.2.0 version 1 MY snapshots remain validation eligible.');
assert.equal(isStoredSnapshotValidationEligible('MY', { scoring_model_version: '2.2.0', my_news_eligibility_version: 1, validation_eligible: false }), false, 'An explicit validation exclusion still applies.');
assert.equal(isStoredSnapshotValidationEligible('MY', { scoring_model_version: '2.1.0', my_news_eligibility_version: 1 }), false, 'Prior v2.1.0 MY snapshots stay timeline-only.');
assert.equal(isStoredSnapshotValidationEligible('MY', { scoring_model_version: '2.0.0', my_news_eligibility_version: 1 }), false, 'Legacy v2.0.0 MY snapshots stay timeline-only even with news eligibility metadata.');
assert.equal(isStoredSnapshotValidationEligible('MY', { scoring_model_version: '2.2.0' }, false), true, 'Current v2.2.0 MY snapshots with news disabled remain eligible because news did not affect their inputs.');
assert.equal(isStoredSnapshotValidationEligible('MY', { scoring_model_version: '2.2.0', validation_eligible: false }, false), false, 'An explicit validation exclusion still applies when MY news is disabled.');
assert.equal(isStoredSnapshotValidationEligible('MY', { scoring_model_version: '2.0.0' }, false), false, 'Legacy v2.0.0 MY snapshots stay timeline-only even when news is disabled.');
assert.equal(isStoredSnapshotValidationEligible('US', { scoring_model_version: '2.2.0' }), true, 'Current v2.2.0 US snapshots are validation eligible.');
assert.equal(isStoredSnapshotValidationEligible('US', { scoring_model_version: '2.2.0' }, false), true, 'Current v2.2.0 US social-off snapshots are validation eligible.');
assert.equal(isStoredSnapshotValidationEligible('US', { scoring_model_version: '2.2.0', validation_eligible: false }), false, 'An explicit US validation exclusion still applies.');
assert.equal(isStoredSnapshotValidationEligible('US', { scoring_model_version: '2.1.0' }), false, 'Prior v2.1.0 US snapshots stay timeline-only rather than mixing into v2.2.0 cohorts.');
assert.equal(isStoredSnapshotValidationEligible('US', { scoring_model_version: '2.0.0' }), false, 'Legacy v2.0.0 US snapshots stay timeline-only rather than mixing into v2.2.0 cohorts.');
assert.equal(isStoredSnapshotValidationEligible('US', {}), false, 'Snapshots without a scoring model version stay timeline-only.');
const { calculateMarketCalibration } = load('src/lib/market-calibration.ts');
const calibrationStart = Date.parse('2026-01-01T00:00:00.000Z');
const calibration = calculateMarketCalibration({
    snapshots: [
        { date: '2026-01-01', score: 55, tier: 'neutral', validationEligible: false, modelVersion: '2.0.0' },
        { date: '2026-01-02', score: 60, tier: 'buy', validationEligible: true, modelVersion: '2.1.0' },
    ],
    prices: Array.from({ length: 45 }, (_, day) => ({
        date: new Date(calibrationStart + day * 86_400_000).toISOString().slice(0, 10),
        close: 100 + day,
    })),
    mode: 'standard', benchmarkSymbol: 'KLCI', benchmarkName: 'FBM KLCI',
});
assert.deepEqual(calibration.timeline.map(item => item.date), ['2026-01-01', '2026-01-02'], 'Pre-rule and legacy snapshots remain on the historical timeline.');
assert.equal(calibration.timeline_only_snapshot_count, 1);
assert.equal(calibration.horizons[0].observations.some(item => item.date === '2026-01-01'), false, 'Legacy snapshots do not enter forward-return validation.');
assert.equal(calibration.horizons[0].observations.some(item => item.date === '2026-01-02'), true, 'Current-model eligible snapshots remain in forward-return validation.');

const recentFixture = marketRequestFixture({ providerOverrides: {
    fetchMarketNews: () => [{ title: 'Company reports profit and strong growth', pubDate: '2026-09-11T23:00:00.000Z', link: 'https://example.test/recent' }],
    fetchMultipleSubreddits: () => [{ title: 'Bull call', selftext: '', created_utc: (now - 60 * 60_000) / 1000, permalink: '/r/bursabets/1', subreddit: 'bursabets' }],
} });
const freshRaw = await recentFixture.signal.fetchRawMarketData('MY', true, true);
assert.ok(freshRaw.newsSentiment > 0, 'A real dated recent headline contributes positive news sentiment.');
assert.ok(freshRaw.redditSentiment > 0, 'A recent Reddit post contributes positive Reddit sentiment.');
assert.equal(freshRaw.combinedSentiment, (freshRaw.redditSentiment * 0.2) + (freshRaw.newsSentiment * 0.8), 'The existing MY 20/80 blend is retained.');

const oldRedditFixture = marketRequestFixture({ providerOverrides: {
    fetchMarketNews: () => [{ title: 'Company reports profit and strong growth', pubDate: '2026-09-11T23:00:00.000Z', link: 'https://example.test/recent' }],
    fetchMultipleSubreddits: () => [{ title: 'Crash loss sell', selftext: '', created_utc: (now - 25 * 60 * 60_000) / 1000, permalink: '/r/bursabets/old', subreddit: 'bursabets' }],
} });
const oldRedditRaw = await oldRedditFixture.signal.fetchRawMarketData('MY', true, true);
assert.equal(oldRedditRaw.redditSentiment, 0, 'A stale Reddit post cannot affect the MY blended score.');
assert.equal(oldRedditRaw.combinedSentiment, oldRedditRaw.newsSentiment * 0.8, 'Missing eligible Reddit evidence keeps its documented 20% contribution at zero.');

const stamp = hoursBefore => new Date(now - hoursBefore * 3_600_000).toISOString();
const usHeadlines = Array.from({ length: 13 }, (_, index) => ({
    title: index === 12 ? 'Stocks surge' : `Market update ${index}`,
    link: `https://example.test/market/${index}`, pubDate: stamp(1), source: 'Wire', contentSnippet: 'crash loss',
}));
const usNewsFixture = headlines => marketRequestFixture({ providerOverrides: {
    fetchMarketNews: (market, scope) => {
        assert.equal(market, 'US');
        assert.equal(scope, 'sentiment');
        return headlines;
    },
} });
const excluded = [stamp(24.001), stamp(-0.001), '2026-09-11', 'not a date', ''].map((pubDate, index) => ({
    ...usHeadlines[0], title: `Markets crash ${index}`, pubDate,
}));
const allNews = usNewsFixture([...usHeadlines, ...excluded]);
for (const enabled of [true, false]) {
    const query = `market=US&enableSocial=${enabled}`;
    const expanded = await request(allNews, query);
    const preview = await request(usNewsFixture(usHeadlines.slice(0, 10)), query);
    assert.equal(preview.metadata.news_evidence.headline_sentiment_score, 50, 'Snippets are not counted as headlines.');
    assert.equal(expanded.metadata.news_evidence.headline_sentiment_score, 54, 'Headline 13 affects the weighted mean.');
    assert.equal(expanded.metadata.news_evidence.within_24h_count, 13);
    assert.equal(expanded.metadata.articles.length, 6, 'The reading preview stays compact.');
    assert.equal(expanded.composite_score, preview.composite_score);
    assert.deepEqual(expanded.components, preview.components);
    assert.deepEqual(expanded.metadata.counterfactuals, preview.metadata.counterfactuals);
    assert.equal(expanded.components.social, undefined, 'A standalone news reading cannot activate social.');
}
const usBoundary = await request(usNewsFixture([
    { ...usHeadlines[0], title: 'Stocks drop', pubDate: 'Fri, 11 Sep 2026 00:00:00 GMT' },
    { ...usHeadlines[1], title: 'Stocks gain', pubDate: stamp(20) },
]), 'market=US&enableSocial=false');
assert.equal(usBoundary.metadata.news_evidence.within_24h_count, 2, 'Exactly 24h is eligible.');
assert.equal(usBoundary.metadata.news_evidence.headline_sentiment_score, 57, 'Four-hour decay and sparse sample adjustment.');
const withoutNews = await request(usNewsFixture(excluded), 'market=US&enableSocial=false');
assert.equal(withoutNews.metadata.news_evidence.headline_sentiment_score, null, 'Missing evidence is distinct from neutral.');
const invalid = structuredClone(usBoundary);
invalid.metadata.news_evidence.headline_sentiment_score = 101;
assert.throws(() => allNews.parseSignal({ success: true, data: invalid }, 'US', 'standard'));
assert.equal(my.metadata.news_evidence.headline_sentiment_score, undefined);
const article = (title, pubDate) => ({ title, pubDate, source: 'Fixture', link: 'https://example.test/feed' });
const redditPost = (title, date) => ({ title, selftext: '', created_utc: typeof date === 'string' ? Date.parse(date) / 1000 : null, subreddit: 'bursabets' });
const twit = (created_at, sentiment) => ({ body: 'Fixture post', created_at, sentiment });
const contributorTimes = marketRequestFixture({ providerOverrides: {
    fetchMarketNews: () => [
        ...Array.from({ length: 10 }, (_, index) => article(`profit ${index}`, stamp(8 + index))),
        article('Excluded by scoring cap', stamp(1)),
        article('Unscored future headline', stamp(-2)),
        article('Unscored stale headline', stamp(25)),
    ],
    fetchMultipleSubreddits: () => [redditPost('Retained neutral input', stamp(6)), ...adapterPosts.slice(1)],
} });
const datedMy = await request(contributorTimes, 'market=MY&enableSocial=true');
assert.equal(datedMy.components.news.last_updated, stamp(6), 'MY observation uses the scoring cap and can be dated by an eligible neutral Reddit sample.');
assert.equal(datedMy.components.news.metadata.evaluated_at, stamp(0));
assert.equal(datedMy.components.news.metadata.retrieved_at, stamp(0));
assert.equal(datedMy.components.news.metadata.timestamp_basis, 'observed');
assert.equal(datedMy.metadata.news_evidence.newest_published_at, stamp(-2), 'The raw newest article does not date the score.');
assert.equal(datedMy.metadata.source_availability.news.eligible_reddit_count, 1, 'Undated adapter posts cannot enable MY evidence.');
const independentClocks = await request(marketRequestFixture({ rawMarketData: {
    socialEvidenceCapturedAt: stamp(2),
    newsItems: [article('Already published at evaluation', stamp(3)), article('Published after evaluation', stamp(1))],
} }), 'market=MY&enableSocial=true');
assert.equal(independentClocks.metadata.news_evidence.newest_published_at, stamp(1));
assert.equal(independentClocks.components.news.last_updated, stamp(3), 'Observation comes from evidence available at evaluation.');
assert.equal(independentClocks.components.news.metadata.evaluated_at, stamp(2));
assert.equal(independentClocks.components.news.metadata.retrieved_at, stamp(0), 'Later retrieval cannot extend the scored publication window.');
const undatedMy = await request(marketRequestFixture({ providerOverrides: {
    fetchMultipleSubreddits: () => adapterPosts.slice(1),
} }), 'market=MY&enableSocial=true');
assert.equal(undatedMy.components.news, undefined);

const freshUsFixture = (reddit = [redditPost('Bull call', stamp(8))], stocktwits = [twit(stamp(6), 'Bearish'), twit(stamp(1))]) => marketRequestFixture({
    sourceConfiguration: { reddit: true, stockTwits: true },
    providerOverrides: {
        fetchMarketNews: () => [article('Unscored context', stamp(0.1))],
        fetchMultipleSubreddits: () => reddit,
        fetchTrendingTwits: () => stocktwits,
    },
});
const datedUs = await request(freshUsFixture(), 'market=US&enableSocial=true');
assert.equal(datedUs.components.social.last_updated, stamp(6), 'US scores Reddit and rated StockTwits. Fresh context and unrated posts cannot advance its observation.');
assert.equal(datedUs.components.social.metadata.timestamp_basis, 'observed');
for (const date of [stamp(25), stamp(-1), null]) {
    const mixedUs = await request(freshUsFixture([redditPost('Bull call', date)]), 'market=US&enableSocial=true');
    assert.equal(mixedUs.components.social.metadata.timestamp_basis, 'retrieved', 'A mixed-age or undated contributing post leaves observation unknown.');
    assert.equal(mixedUs.components.social.last_updated, mixedUs.components.social.metadata.retrieved_at);
    assert.equal(mixedUs.composite_score, datedUs.composite_score, 'Dating leaves US v2.2.0 scoring intact.');
    assert.equal(mixedUs.components.social.value, datedUs.components.social.value);
}
const undatedTwit = await request(freshUsFixture(undefined, [twit(undefined, 'Bearish')]), 'market=US&enableSocial=true');
assert.equal(undatedTwit.components.social.metadata.timestamp_basis, 'retrieved');
const unratedUs = await request(freshUsFixture(undefined, [twit(stamp(1))]), 'market=US&enableSocial=true');
assert.equal(unratedUs.components.social.metadata.timestamp_basis, 'retrieved', 'An available unrated-only source has no dated scoring sample.');
const emptyUs = await request(freshUsFixture([], []), 'market=US&enableSocial=true');
assert.equal(emptyUs.components.social, undefined, 'US contextual RSS cannot activate or date the social score.');

const { marketEvidenceCoverage, marketIndicatorFreshness } = load('src/lib/market-evidence-coverage.ts');
assert.ok(marketEvidenceCoverage(datedMy, stamp(0)).freshKeys.includes('news'));
assert.equal(marketIndicatorFreshness(datedMy.components.news, stamp(-18)), 'fresh', 'Precisely 24 hours is within the freshness window.');
assert.equal(marketIndicatorFreshness(datedMy.components.news, stamp(-18.01)), 'stale', 'Hours, not reporting calendar dates, determine rolling freshness.');
assert.equal(marketIndicatorFreshness(datedMy.components.news, stamp(0.1)), 'unknown', 'An evaluation cannot substantiate a reference that predates it.');
const wrongClock = structuredClone(datedMy);
wrongClock.components.news.metadata.evaluated_at = '2026-02-30T05:00:00Z';
const accepted = contributorTimes.parseSignal({ success: true, data: wrongClock }, 'MY', 'standard');
assert.equal(accepted.components.news.metadata.timestamp_basis, null);
assert.equal(accepted.components.news.metadata.evaluated_at, undefined);
assert.equal(accepted.components.news.metadata.retrieved_at, stamp(0));
assert.ok(marketEvidenceCoverage(accepted, stamp(0)).unknownDateKeys.includes('news'));
const { parseStoredComponentReadings } = load('src/lib/signal-change.ts');
const write = contributorTimes.calls.find(call => call.query.startsWith('INSERT INTO signal_snapshots'));
const archive = write.values.flatMap(value => {
    if (typeof value !== 'string') return [];
    try { return [JSON.parse(value)]; } catch { return []; }
}).find(value => value?.news?.timestamp_basis === 'observed');
assert.equal(archive.news.evaluated_at, stamp(0));
assert.equal(archive.news.retrieved_at, stamp(0));
assert.equal(parseStoredComponentReadings(archive).find(item => item.key === 'news').timestamp_basis, 'observed');
delete archive.news.evaluated_at;
assert.equal(parseStoredComponentReadings(archive).find(item => item.key === 'news').timestamp_basis, null, 'An older archived clock without evaluation proof is not an observation.');

const usFixture = marketRequestFixture({ sourceConfiguration: { reddit: false, stockTwits: false } });
const us = await request(usFixture, 'market=US&enableSocial=true');
assert.deepEqual(us.metadata.source_availability.reddit, { status: 'unconfigured', count: 0 });
assert.deepEqual(us.metadata.source_availability.stocktwits, { status: 'disabled', count: 0 });
assert.equal(us.metadata.source_availability.naaim.status, 'no-current-reading');
assert.equal(us.metadata.source_availability.bofa.status, 'manual-reading-unavailable');

const { ConnectedIndicator, ConnectedPanels, emptyScenario } = load('src/components/shared/MarketConnectedPanels.tsx');
const { MarketIndicatorEvidence } = load('src/components/shared/MarketIndicatorEvidence.tsx');
const emptyHistory = { loading: false, error: '', loaded: 0, pending: 0, failed: 0, unavailable: 0, total: 0 };
const rollingSignal = { ...datedMy, components: { news: datedMy.components.news }, metadata: { ...datedMy.metadata, score_drivers: [] } };
function renderClassicFreshness(signal, freshnessReference) {
    const props = { signal, freshnessReference, onSelect: () => {} };
    return [
        createElement(MarketIndicatorEvidence, { ...props, inputKeys: ['news'], configured: {}, sourceEnabled: true }),
        createElement(ConnectedIndicator, { ...props, indicatorKey: 'news', onClose: () => {}, historyState: emptyHistory, onRetryHistory: () => {} }),
        createElement(ConnectedPanels, { ...props, tab: 'Evidence', advanced: true, scenario: emptyScenario(), setScenario: () => {} }),
    ].map(element => renderToStaticMarkup(element));
}
for (const markup of renderClassicFreshness(rollingSignal, stamp(-18.01))) {
    assert.match(markup, /Stale · included by service/, 'All classic evidence surfaces honor the exact rolling limit.');
}
const dateOnlySignal = { ...rollingSignal, components: { news: { ...datedMy.components.news,
    last_updated: '2026-09-12T16:00:00.000Z',
    metadata: { timestamp_basis: 'observed', evaluated_at: '2026-09-12T18:00:00.000Z', retrieved_at: '2026-09-12T18:01:00.000Z' },
} } };
for (const markup of renderClassicFreshness(dateOnlySignal, '2026-09-13')) {
    assert.match(markup, /Freshness unknown/, 'An ambiguous date-only reference stays unknown in all classic evidence surfaces.');
    assert.doesNotMatch(markup, /Stale · included by service|>Included(?: by service)?</);
}
const unavailableSignal = {
    mode: 'standard', components: {},
    metadata: {
        market: 'US', data_freshness: {}, weight_distribution: {},
        source_availability: us.metadata.source_availability,
    },
};
const renderMissing = indicatorKey => renderToStaticMarkup(createElement(ConnectedIndicator, {
    signal: unavailableSignal, freshnessReference: '', indicatorKey, onClose: () => {}, history: [],
    historyState: emptyHistory,
    onRetryHistory: () => {}, sourceEnabled: true,
}));
assert.match(renderMissing('social'), /15\.0% · held as neutral reserve/);
assert.match(renderMissing('social'), /Reddit: OAuth is not configured; StockTwits: disabled by configuration/);
assert.match(renderMissing('naaim'), /No configured scoring weight/);
assert.match(renderMissing('naaim'), /No current .* observation was supplied/);
assert.doesNotMatch(renderMissing('naaim'), /delayed|parsable|failed/);
assert.match(renderMissing('bofa'), /No configured scoring weight/);
assert.match(renderMissing('bofa'), /No current .* observation was supplied/);

const { calculateCompositeScoreV2 } = load('src/lib/sentiment-calculator-v2.ts');
const { getIndicatorBaseWeights } = load('src/lib/indicator-registry.ts');
const { calculateSentimentScore } = load('src/lib/sentiment-calculator.ts');
const { normalizePutCallRatio } = load('src/lib/market-indicators.ts');
assert.equal(SCORING_MODEL_VERSION, '2.2.0', 'Backfill script stamps active scoring model version 2.2.0.');
const parityCases = [
    { label: 'calm-full', vix: 18, social: 0.25, putCall: 0.85, aaii: 38 },
    { label: 'mid-stress-full', vix: 32, social: -0.4, putCall: 1.05, aaii: 26 },
    { label: 'full-stress-full', vix: 45, social: -0.75, putCall: 1.2, aaii: 21 },
    { label: 'long-range-vix-only', vix: 32, social: null, putCall: null, aaii: null },
];
for (const sample of parityCases) {
    const vixScored = calculateSentimentScore({ vix: sample.vix, social: sample.social ?? 0 }, { vixBaseWeight: 0.60, socialBaseWeight: 0.40 });
    for (const mode of ['standard', 'contrarian']) {
        for (const enableSocial of [true, false]) {
            const actualWeights = backfillWeightsFor(sample.vix, enableSocial);
            const expectedWeights = getIndicatorBaseWeights('US', { vixValue: sample.vix, highVolatilityOverride: sample.vix > 25, enableSocial });
            assert.equal(expectedWeights.naaim ?? 0, 0, `${sample.label}/${mode}/social=${enableSocial} naaim has zero weight`);
            for (const key of ['vix', 'social', 'put_call', 'aaii']) {
                assert.ok(Math.abs((actualWeights[key] ?? 0) - (expectedWeights[key] ?? 0)) < 1e-9, `${sample.label}/${mode}/social=${enableSocial} weight ${key}`);
            }
            const backfillResult = calculateBackfill({
                date: '2026-08-28', mode, enableSocial,
                inputs: {
                    vix: { date: '2026-08-28', value: sample.vix },
                    social: sample.social === null ? null : { date: '2026-08-28', value: sample.social },
                    putCall: sample.putCall === null ? null : { date: '2026-08-28', value: sample.putCall },
                    aaii: sample.aaii === null ? null : { date: '2026-08-27', value: sample.aaii },
                },
            });
            const expectedSignal = calculateCompositeScoreV2([
                { name: 'vix', display_name: 'VIX Index', value: sample.vix, score: vixScored.components.vixScore, weight: 0, signal: 'neutral', enabled: true, last_updated: '2026-08-28' },
                ...(enableSocial ? [{ name: 'social', display_name: 'Social Sentiment', value: sample.social ?? 0, score: sample.social === null ? 50 : vixScored.components.socialScore, weight: 0, signal: 'neutral', enabled: true, last_updated: '2026-08-28' }] : []),
                ...(sample.putCall === null ? [] : [{ name: 'put_call', display_name: 'Put/call ratio', value: sample.putCall, score: normalizePutCallRatio(sample.putCall), weight: 0, signal: 'neutral', enabled: true, last_updated: '2026-08-28' }]),
                ...(sample.aaii === null ? [] : [{ name: 'aaii', display_name: 'AAII Sentiment', value: sample.aaii, score: Math.min(Math.max(((sample.aaii - 20) / 30) * 100, 0), 100), weight: 0, signal: 'neutral', enabled: true, last_updated: '2026-08-27' }]),
            ], { market: 'US', mode, enableSocial });
            assert.equal(backfillResult.components.naaim, undefined, `${sample.label}/${mode}/social=${enableSocial} backfill excludes naaim`);
            assert.equal(expectedSignal.components.naaim, undefined, `${sample.label}/${mode}/social=${enableSocial} scorer excludes naaim`);
            assert.equal(backfillResult.score, expectedSignal.composite_score, `${sample.label}/${mode}/social=${enableSocial} score`);
            assert.equal(backfillResult.tier, expectedSignal.tier, `${sample.label}/${mode}/social=${enableSocial} tier`);
            assert.equal(backfillResult.confidence, expectedSignal.confidence.level, `${sample.label}/${mode}/social=${enableSocial} confidence`);
            for (const [key, comp] of Object.entries(expectedSignal.components)) {
                assert.ok(Math.abs(backfillResult.components[key].weight - comp.weight) < 1e-9, `${sample.label}/${mode}/social=${enableSocial} component ${key} weight`);
            }
        }
    }
}

console.log('Market data clarity regression passed: missing-input reasons and configured weights, source states, and news publication evidence are accurate.');
