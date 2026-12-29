// Runs the shipped backup search and player lookup against a fake Twitch: how long the search takes, how many
// sessions it opens, which quality is served, and that a cached player lookup never outlives the player.
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'twitch-adblock.js'), 'utf8');
const names = [...src.matchAll(/^    (?:async )?function (\w+)\(/gm)].map((m) => m[1]);
const grab = (name) => { const a = src.search(new RegExp('^    (async )?function ' + name + '\\(', 'm')); return src.slice(a, src.indexOf('\n    }\n', a) + 7); };
const blob = [...src.slice(src.indexOf('const newBlobStr = `')).matchAll(/\$\{(\w+)\.toString\(\)\}/g)].map((m) => m[1]).filter((n) => names.includes(n) && n !== 'getAccessToken');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const seg = (ms, live) => '#EXT-X-PROGRAM-DATE-TIME:' + new Date(ms).toISOString() + '\n#EXTINF:2.000,' + (live ? 'live' : 'Amazon|1') + '\nhttps://x/' + ms + '.ts\n';
const list = (first, startMs, n, adSecs) => '#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:' + first + '\n#EXT-X-TWITCH-LIVE-SEQUENCE:' + first + '\n'
    + (adSecs ? '#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-stitched-ad",START-DATE="' + new Date(startMs).toISOString() + '",DURATION=' + adSecs + '\n' : '')
    + Array.from({ length: n }, (_, i) => seg(startMs + i * 2000, !adSecs)).join('');
const master = (type, res) => '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=' + res + ',CODECS="avc1.4D0028,mp4a.40.2",FRAME-RATE=60.000\nhttps://v/' + type + '.m3u8\n';
// clean(type, atMs) says whether that session is ad-free then; adSecs(type) is its ad's length.
function world(clean, adSecs, tokenFails) {
    const T0 = Date.now(), tokens = [], logs = [], posts = [];
    let clock = 0;
    const s = {};
    const getAccessToken = async (channel, type) => { tokens.push(type); await wait(30); const bad = tokenFails && tokenFails(type);
        return { status: 200, json: async () => ({ data: { streamPlaybackAccessToken: bad ? null : { signature: 's', value: type } } }) }; };
    const realFetch = async (url) => {
        const usher = url.includes('usher.ttvnw.net');
        await wait(usher ? 30 : 10);
        const type = usher ? new URL(url).searchParams.get('token') : url.match(/v\/(.*)\.m3u8/)[1];
        const first = 1000 + clock / 2;
        const text = usher ? master(type, type === 'autoplay' ? '640x360' : '1920x1080')
            : clean(type, clock) ? list(first, T0 + clock * 1000, 10) : list(first, T0, 10, adSecs(type));
        return { status: 200, text: async () => text };
    };
    const body = blob.map(grab).join('\n') + '\ndeclareOptions(self);\nreturn { processM3U8, createStreamInfo };';
    const w = new Function('self', 'console', 'postMessage', 'fetch', 'getAccessToken', 'with (self) { return (function () {' + body + '})(); }')(
        s, { log: (m) => logs.push(m), error: (m) => logs.push(m) }, (m) => posts.push(m), async () => ({ blob: async () => null }), getAccessToken);
    const si = w.createStreamInfo('chan', '', '');
    si.Urls['https://main.m3u8'] = { Resolution: '1920x1080', FrameRate: 60, Codecs: 'avc1.4D0028' };
    s.StreamInfosByUrl['https://main.m3u8'] = si;
    const poll = async (at) => { clock = at; const t = Date.now(); const text = await w.processM3U8('https://main.m3u8', list(1000 + at / 2, T0 + at * 1000, 10, 180).replace('START-DATE="' + new Date(T0 + at * 1000).toISOString(), 'START-DATE="' + new Date(T0).toISOString()), realFetch); return { ms: Date.now() - t, text }; };
    // Main opened on a pre-roll: numbered from 0, only ads so far, its first segment dated startSecs after T0.
    const pollPreroll = async (at, startSecs) => { clock = at; return w.processM3U8('https://main.m3u8', list(0, T0 + startSecs * 1000, 2 + at / 2, 60).replace(/#EXT-X-TWITCH-LIVE.*\n/, ''), realFetch); };
    // Mid-stream with main's numbers 'drift' ahead of the live numbers, as after an earlier break: the last 'ads' of 10 segments are ads.
    const pollDrifted = async (at, drift, ads) => { clock = at; const first = 1000 + at / 2; let k = 0;
        const text = list(first, T0 + at * 1000, 10).replace('SEQUENCE:' + first, 'SEQUENCE:' + (first + drift)).replace(/,live/g, () => ++k > 10 - ads ? ',Amazon|1' : ',live')
            .replace('#EXT-X-PROGRAM', '#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-stitched-ad",START-DATE="' + new Date(T0 + 18000).toISOString() + '",DURATION=60\n#EXT-X-PROGRAM');
        return w.processM3U8('https://main.m3u8', text, realFetch); };
    return { s, si, tokens, logs, poll, pollPreroll, pollDrifted, at: () => clock };
}
(async () => {
    // First type clean: served at once, and at most one session opened that was not needed.
    let w = world(() => true, () => 30);
    await w.poll(0);
    assert.strictEqual(w.si.ActiveBackupPlayerType, 'site-PS4');
    assert.ok(w.tokens.length <= 2, 'opened ' + w.tokens);
    // Order still decides, not speed: the first clean type in the list wins.
    w = world((t) => t === 'site-IOS' || t === 'dashboard', () => 30);
    const found = await w.poll(0);
    assert.strictEqual(w.si.ActiveBackupPlayerType, 'site-IOS');
    assert.strictEqual(new Set(w.tokens).size, w.tokens.length, 'no type opened twice: ' + w.tokens);
    // One at a time, 9 ad-laden types would take 9 x 70ms.
    w = world(() => false, () => 180);
    const all = await w.poll(0);
    assert.strictEqual(new Set(w.tokens).size, 9);
    assert.strictEqual(w.tokens.length, 9, 'opened ' + w.tokens);
    assert.ok(all.ms < 500, 'full search took ' + all.ms + 'ms');
    console.log('search: 4th type clean ' + found.ms + 'ms, all ad-laden ' + all.ms + 'ms, ' + w.tokens.length + ' tokens');
    // Refused tokens: every type is still counted as refused, and the stream moves to signed-in tokens as before.
    w = world(() => true, () => 30, () => true);
    await w.poll(0);
    assert.strictEqual(w.si.SignedInBackupFallback, true, 'refusals counted');
    // Only the 360p autoplay is clean, then a full-quality session's 20s ad ends: the picture goes back to 1080p.
    w = world((t, at) => t === 'autoplay' || (t === 'embed' && at >= 20), (t) => t === 'embed' ? 20 : 180);
    await w.poll(0);
    assert.strictEqual(w.si.ActiveBackupPlayerType, 'autoplay');
    const before = w.tokens.length;
    for (let at = 2; at <= 30; at += 2) { const r = await w.poll(at); assert.ok(r.text.includes(',live') && !r.text.includes('stitched-ad'), 'picture kept at ' + at + 's'); }
    assert.strictEqual(w.si.ActiveBackupPlayerType, 'embed', 'back to full quality');
    console.log('quality: back on 1080p during the break, ' + (w.tokens.length - before) + ' further token(s)');
    // Pre-roll with a clean backup some seconds late. It used to be given up for the whole ad (black screen). 4s late it
    // plays at once; 16s late it plays as soon as it is close enough. No new token either way.
    for (const [start, blank] of [[22, 0], [34, 4]]) {
        w = world(() => true, () => 30);
        const shown = [];
        let opened = 0;
        for (let at = 0; at <= 12; at += 2) { shown.push((await w.pollPreroll(at, start)).includes(',live')); if (!at) { opened = w.tokens.length; } }
        assert.deepStrictEqual(shown, shown.map((x, i) => i >= blank), 'late backup, main starting at ' + start);
        assert.strictEqual(w.tokens.length, opened, 'no new token for it');
    }
    // One that stands still is dropped after 10 looks, and main is held as before.
    w = world(() => true, () => 30);
    for (let i = 0; i < 14; i++) { await w.pollPreroll(0, 34); }
    assert.ok(w.si.MainHeldForAdsAt > 0 && w.si.MainHeldRetryType === '' && w.si.MainHeldRetries === 10 && w.tokens.length <= 2);

    // Mid-stream every session gets the break 6s after it is opened, and a new one is clean again (lvndmark, 2026-12-29).
    // The search stays on the type that proved clean twice, instead of going through all of them down to 360p.
    const openedAt = {};
    w = world((t, at) => at - openedAt[t] < 6, () => 60, (t) => { openedAt[t] = w.at(); return false; });
    const servedTypes = new Set();
    for (let at = 0; at <= 90; at += 2) { const r = await w.poll(at); assert.ok(r.text.includes(',live'), 'picture at ' + at + 's'); servedTypes.add(w.si.ActiveBackupPlayerType); }
    assert.ok(servedTypes.size <= 2 && !servedTypes.has('autoplay'), 'served ' + [...servedTypes]);
    console.log('mid-stream: 90s break served from ' + [...servedTypes] + ', ' + w.tokens.length + ' tokens');

    // The second break of a page: main's numbers have moved ahead of the live ones the backups use. The backup must go on in
    // main's numbers, or the player waits for numbers it has played (omnivorex, 2026-12-29: 11s). Behind, ahead and equal.
    for (const drift of [6, 1, -3, 0]) {
        w = world(() => true, () => 30);
        for (let at = 0; at <= 16; at += 2) {
            const got = await w.pollDrifted(at, drift, 1 + at / 2);
            assert.strictEqual(+got.match(/MEDIA-SEQUENCE:(\d+)/)[1], 1000 + at / 2 + drift, 'number at ' + at + 's with drift ' + drift);
            assert.ok(got.includes(',live') && !got.includes('Amazon'));
        }
    }

    // Player lookup: same answer from the cache, a swapped player seen at once, an unmounted one never returned.
    let visits = 0, now = 1e6;
    const rootStub = {};
    const fiber = (stateNode, ...children) => { const f = { get stateNode() { visits++; return stateNode; }, child: children[0] || null, sibling: null, return: null };
        children.forEach((c, i) => { c.return = f; c.sibling = children[i + 1] || null; }); if (stateNode && stateNode.isC) { stateNode._reactInternals = f; } return f; };
    const comp = (instance) => ({ isC: 1, setPlayerActive() {}, props: { mediaPlayerInstance: instance } });
    const stateComp = () => ({ isC: 1, setSrc() {}, setInitialPlaybackSettings() {} });
    const chat = () => Array.from({ length: 2000 }, () => fiber({}));
    const p1 = { id: 1 }, c1 = comp(p1), s1 = stateComp();
    const c1f = fiber(c1), top = fiber(rootStub, ...chat(), c1f, fiber(s1));
    const rootEl = { __reactContainer$x: top };
    const doc = { querySelector: (q) => q === '#root' ? rootEl : {} };
    const get = new Function('document', 'Date', 'console', 'watchPlayerErrors', 'let cachedRootNode = null;\n' + grab('getPlayerAndState') + 'return getPlayerAndState;')(doc, { now: () => now }, { log() {} }, () => {});
    assert.strictEqual(get().player, p1); const walk = visits; visits = 0; now += 600;
    assert.strictEqual(get().player, p1); assert.strictEqual(get().state, s1);
    console.log('player lookup: ' + walk + ' nodes the first time, ' + visits / 2 + ' while cached');
    assert.ok(visits < walk / 100);
    const p2 = { id: 2 }; c1.props = { mediaPlayerInstance: p2 };
    assert.strictEqual(get().player, p2, 'swapped player');
    c1f.return = null; const c3 = comp({ id: 3 }), c3f = fiber(c3); top.child = c3f; c3f.return = top; c3f.sibling = s1._reactInternals;
    assert.strictEqual(get().player.id, 3, 'unmounted player is dropped at once');
    console.log('search tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
