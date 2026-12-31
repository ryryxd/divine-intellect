// Runs the shipped repair of picture lengths (1.4.6) on pieces shaped like the ones Twitch's player hands to the browser.
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'twitch-adblock.js'), 'utf8');
const a = src.indexOf('    const pictureRepair ='), b = src.indexOf('    function hookVideoInput()');
assert(a > 0 && b > a, 'repair code not found');
const fresh = () => new Function('console', src.slice(a, b) + 'return { repair: repairPictureLengths, state: pictureRepair };')({ log() {} });
const u32 = (...n) => { const x = Buffer.alloc(4 * n.length); n.forEach((v, i) => x.writeUInt32BE(v >>> 0, 4 * i)); return x; };
const box = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([u32(body.length + 8), Buffer.from(type), body]); };
const init = (kind, scale, id = 1) => Buffer.concat([box('ftyp', Buffer.from('isom')), box('moov', box('mvex', box('trex', u32(0, id, 1, 0, 0, 0))),
    box('trak', box('tkhd', u32(0, 0, 0, id)), box('mdia', box('mdhd', u32(0, 0, 0, scale)), box('hdlr', u32(0, 0), Buffer.from(kind)))))]);
// where: the length sits in the trun (as Twitch's player writes it) or in the tfhd.
const piece = (start, length, { id = 1, count = 1, where = 'trun' } = {}) => { const t = Buffer.alloc(12); t.writeUInt32BE(0x01000000, 0); t.writeBigUInt64BE(BigInt(start), 4);
    const trun = where === 'trun' ? box('trun', u32(0x000301, count, 100), ...Array.from({ length: count }, () => u32(length, 9))) : box('trun', u32(0x000201, count, 100, 9));
    return Buffer.concat([box('moof', box('traf', where === 'trun' ? box('tfhd', u32(0x020000, id)) : box('tfhd', u32(0x020008, id, length)), box('tfdt', t), trun)), box('mdat', Buffer.alloc(9, 7))]); };
const lengthOf = (data, where = 'trun') => { const x = Buffer.from(data.buffer ? data : new Uint8Array(data)); return where === 'trun' ? x.readUInt32BE(x.indexOf('trun') + 16) : x.readUInt32BE(x.indexOf('tfhd') + 12); };
for (const where of ['trun', 'tfhd']) {
    const { repair, state } = fresh(), sb = {}, F = 16667, S = 1000000, give = (start, length) => { const p = piece(start, length, { where }), r = repair(sb, p, 0); return { p, r }; };
    repair(sb, init('vide', S), 0);
    for (let i = 0; i < 120; i++) { const { p, r } = give(20 * S + i * F, F); assert.strictEqual(r, p, 'ordinary pictures are handed on untouched'); }
    // 4s again: from here on Twitch's player says every picture lasts 3.984s.
    for (let i = 0; i < 300; i++) { const { p, r } = give(18 * S + i * F, 3984000); assert.notStrictEqual(r, p); assert(Math.abs(lengthOf(r, where) - F) <= 1); assert.strictEqual(r.length, p.length); assert.strictEqual(lengthOf(p, where), 3984000, 'the original is not changed'); }
    assert.strictEqual(state.count, 300);
    // Correct ones after it stay as they are, also a long one before a real gap.
    for (let i = 300; i < 330; i++) { const { p, r } = give(18 * S + i * F, F); assert.strictEqual(r, p); }
    const gap = give(18 * S + 330 * F, 2000000); assert.strictEqual(gap.r, gap.p, 'a long picture before a gap stays');
    const after = give(18 * S + 330 * F + 2000000, F); assert.strictEqual(after.r, after.p);
}
// Several pieces in one go, a view on a larger buffer, and an ArrayBuffer.
{ const { repair } = fresh(), sb = {}; repair(sb, init('vide', 90000), 0); repair(sb, Buffer.concat([piece(900000, 1500), piece(901500, 1500)]), 0);
    const two = Buffer.concat([piece(720000, 180000), piece(721500, 180000)]), big = new Uint8Array(two.length + 32); big.set(two, 16);
    const x = repair(sb, new DataView(big.buffer, 16, two.length), 0); assert.strictEqual(x.byteLength, two.length); assert.strictEqual(lengthOf(x), 1500); assert.strictEqual(lengthOf(x.subarray(two.length / 2)), 1500);
    const y = repair(sb, new Uint8Array(piece(723000, 180000)).buffer, 0); assert.strictEqual(lengthOf(y), 1500); }
// Twitch's player sends the video's description again ahead of every 2s piece: the first picture after it is repaired too.
{ const { repair, state } = fresh(), sb = {}; repair(sb, init('vide', 1000000), 0); for (let i = 0; i < 9; i++) { repair(sb, piece(20000000 + i * 16667, 16667), 0); }
    for (let i = 0; i < 9; i++) { if (i % 3 === 0) { repair(sb, init('vide', 1000000), 0); } assert.strictEqual(lengthOf(repair(sb, piece(16000000 + i * 16667, 4001000), 0)), 16667, 'picture ' + i); }
    assert.strictEqual(state.count, 9); }
// Left alone: sound, pieces with many pictures, low frame rates, and things that are not video.
{ const { repair } = fresh(), sb = {}, same = (d, why) => assert.strictEqual(repair(sb, d, 0), d, why);
    same(init('soun', 48000)); same(piece(48000, 1024)); same(piece(0, 480000), 'sound');
    same(init('vide', 90000)); same(piece(900000, 1500)); same(piece(720000, 180000, { count: 2 }), 'many pictures'); same(piece(0, 180000), 'after such a piece nothing is known');
    same(init('vide', 1000)); for (let i = 0; i < 9; i++) { same(piece(i * 200, 200), '5 pictures a second'); }
    for (const d of [Buffer.alloc(0), Buffer.from('G@\x11junkjunkjunk'), Buffer.concat([u32(4), Buffer.from('moof')]), piece(1, 1).subarray(0, 50)]) { try { same(d, 'junk'); } catch (e) { if (e.code === 'ERR_ASSERTION') { throw e; } } } }
console.log('sync tests passed');
