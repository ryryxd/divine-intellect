// Runs the shipped renumbering on playlists shaped like the ones Twitch served on 2026-12-28 (jynxzi).
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'twitch-adblock.js'), 'utf8');
const grab = (name) => { const a = src.indexOf('    function ' + name + '('); return src.slice(a, src.indexOf('\n    }\n', a) + 7); };
const { read, align, extra, shift } = new Function(['readSegmentNumbers', 'alignBackupNumbering', 'mainNumberCorrection', 'shiftSegmentNumbers'].map(grab).join('') + 'return { read: readSegmentNumbers, align: alignBackupNumbering, extra: mainNumberCorrection, shift: shiftSegmentNumbers };')();
const T0 = Date.parse('2026-12-28T23:07:48.938Z');
const seg = (ms, live, secs = 2) => '#EXT-X-PROGRAM-DATE-TIME:' + new Date(ms).toISOString() + '\n#EXTINF:' + secs.toFixed(3) + ',' + (live ? 'live' : 'Amazon|1') + '\nhttps://x/' + ms + '.ts\n';
// A clean session: segment number = live number, 2s each, #8204 at T0.
const clean = (first, n) => '#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:' + first + '\n#EXT-X-TWITCH-LIVE-SEQUENCE:' + first + '\n#EXT-X-TWITCH-ELAPSED-SECS:100.000\n'
    + Array.from({ length: n }, (_, i) => seg(T0 + (first - 8204 + i) * 2000, true)).join('') + '#EXT-X-TWITCH-PREFETCH:https://x/p\n';
// Main opened on a 15.2s pre-roll at 23:08:12.938: 8 ad segments numbered from 0, then live #8 = live number 8224.
const adStart = T0 + 24000;
const main = (ads, live) => '#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-DISCONTINUITY\n'
    + Array.from({ length: ads }, (_, i) => seg(adStart + i * 2000, false, i === 7 ? 1.235 : 2)).join('')
    + (live ? '#EXT-X-DISCONTINUITY\n#EXT-X-TWITCH-LIVE-SEQUENCE:8224\n' + Array.from({ length: live }, (_, i) => seg(adStart + 15235 + i * 2000, true)).join('') : '');
const liveOf = (text) => Object.fromEntries(read(text).filter((s) => s.live !== null).map((s) => [s.live, s.seq]));

const info = { MainLiveOffset: null };
const first = align(info, main(4, 0), clean(8204, 14));
assert.strictEqual(info.MainLiveOffset, 8216, 'offset from time stamps equals the one main shows later (8224 - 8)');
assert.deepStrictEqual(read(first).map((s) => s.seq), [0, 1], 'starts at main number 0, older segments dropped');
assert.ok(first.includes('#EXT-X-TWITCH-ELAPSED-SECS:124\n') && first.includes('#EXT-X-TWITCH-PREFETCH:'));
// Every later poll keeps the same number for the same segment, and so does main when it comes back.
for (let first8 = 8205; first8 < 8230; first8++) for (const [live, seq] of Object.entries(liveOf(align(info, main(8, 0), clean(first8, 14))))) assert.strictEqual(seq, live - 8216);
for (const [live, seq] of Object.entries(liveOf(main(8, 4)))) assert.strictEqual(seq, live - 8216, 'main continues in the same numbers');
assert.strictEqual(align({ MainLiveOffset: null }, main(8, 4), clean(8204, 14)) !== null, true);
// Mid-stream: main at 8000+ with a session numbered from 0 behind it.
const own0 = clean(8204, 14).replace('MEDIA-SEQUENCE:8204', 'MEDIA-SEQUENCE:5');
assert.strictEqual(read(align({ MainLiveOffset: null }, clean(8202, 14), own0))[0].seq, 8204);
// A clean session running up to 5 segments late on a pre-roll is moved up so its newest two play at once, and keeps its numbers.
const lateInfo = { MainLiveOffset: null };
assert.deepStrictEqual(read(align(lateInfo, main(4, 0), clean(8199, 14))).map((s) => [s.live, s.seq]), [[8211, 0], [8212, 1]]);
assert.deepStrictEqual(read(align(lateInfo, main(6, 0), clean(8201, 14))).map((s) => [s.live, s.seq]), [[8211, 0], [8212, 1], [8213, 2], [8214, 3]]);
// Back from a backup after a break whose ads used 3 numbers more than the live video they covered: the same live segment gets
// the number the player had for it, so nothing plays twice. Also when main is behind, by time stamp alone, and a second time.
const played = clean(8300, 14);
for (const off of [3, -2, 0]) {
    const back = clean(8302, 14).replace('MEDIA-SEQUENCE:8302', 'MEDIA-SEQUENCE:' + (8302 + off));
    assert.strictEqual(extra(played, back), off);
    assert.deepStrictEqual(liveOf(shift(back, off))[8313], 8313);
    assert.strictEqual(extra(played, shift(back, off)), 0);
    assert.strictEqual(extra(played, back.replace(/#EXT-X-TWITCH-LIVE.*\n/, '')), off);
}
assert.strictEqual(shift(played, 0), played);
for (const bad of ['', null, undefined, '#EXTM3U']) { assert.strictEqual(extra(bad, played), 0); assert.strictEqual(extra(played, bad), 0); }
// The same at the end of an OPENING ad, where main still lists the whole ad from number 0 (1.4.7, rodriguezfgc 2027-01-01): 3 ads of
// 15.2, 15.2 and 17.6s are 25 segments for 24 segments of live video. Every live segment keeps the number the player had.
{ let ads = '', at = T0, n = 0; for (const d of [15.2, 15.2, 17.6]) { ads += '#EXT-X-DISCONTINUITY\n'; for (let left = d; left > 0.01; left -= 2) { ads += seg(at, false, Math.min(2, left)); at += Math.min(2, left) * 1000; n++; } }
    const head = '#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-TWITCH-ELAPSED-SECS:50.000\n#EXT-X-DATERANGE:ID="stitched-ad-1"\n';
    const back = (live) => head + ads + '#EXT-X-DISCONTINUITY\n#EXT-X-TWITCH-LIVE-SEQUENCE:8228\n' + Array.from({ length: live }, (_, i) => seg(at + i * 2000, true)).join('');
    const o = { MainLiveOffset: null }; align(o, head + ads, clean(8194, 12));
    const served = align(o, back(2), clean(8216, 14)), by = extra(served, back(2)), had = liveOf(served);
    assert.strictEqual(n, 25); assert.strictEqual(liveOf(back(2))[8229], had[8229] + 1, 'main lists it one too high'); assert.strictEqual(by, 1);
    for (const live of [2, 3, 9]) { const t = shift(back(live), by); for (const [k, seq] of Object.entries(liveOf(t))) { assert.strictEqual(seq, had[8229] + (k - 8229)); }
        assert.strictEqual(read(t).length, n + live - 1); assert.strictEqual(read(t)[0].seq, 0); assert(t.includes('stitched-ad-1') && t.includes('ELAPSED-SECS:52\n')); }
    // Dropping live segments keeps the live numbers right, and a list with nothing left is not corrected.
    assert.deepStrictEqual(read(shift(clean(8204, 6).replace('SEQUENCE:8204', 'SEQUENCE:0'), 2)).map((x) => [x.seq, x.live]), [[0, 8206], [1, 8207], [2, 8208], [3, 8209]]);
    assert.strictEqual(extra(clean(8204, 6).replace('SEQUENCE:8204', 'SEQUENCE:0'), clean(8204, 2).replace('SEQUENCE:8204', 'SEQUENCE:9')), 9); }
// Refused rather than guessed: ads at the backup's edge, no live numbers, nothing left to serve, garbage.
assert.strictEqual(align({ MainLiveOffset: null }, main(4, 0), main(4, 0)), null);
assert.strictEqual(align({ MainLiveOffset: null }, main(4, 0), clean(8204, 14).replace(/#EXT-X-TWITCH-LIVE.*\n/, '')), null);
assert.strictEqual(align({ MainLiveOffset: null }, main(4, 0), clean(8204, 5)), null);
for (const bad of ['', null, undefined, '#EXTM3U']) { assert.strictEqual(align({ MainLiveOffset: null }, main(4, 0), bad), null); assert.strictEqual(align({ MainLiveOffset: null }, bad, clean(8204, 14)), null); }
console.log('numbering tests passed');
