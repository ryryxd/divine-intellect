// Shows one part of twitch-adblock.js, so nobody has to read the whole file (about 130,000 tokens).
//   node tools/code.js            every function: line, length, name
//   node tools/code.js NAME       one function with line numbers (over 150 lines: an outline of it)
//   node tools/code.js 2600-2680  those lines
//   node tools/code.js -s TEXT    lines containing TEXT, each with the function it is in (at most 40)
const fs = require('fs'), path = require('path');
const L = fs.readFileSync(path.join(__dirname, '..', 'twitch-adblock.js'), 'utf8').split('\n');
const cut = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);
const fns = [];
L.forEach((l, i) => {
    const m = l.match(/^( *)(?:async )?function\*? ([\w$]+)/);
    if (!m) return;
    let end = i;
    if (/\{\s*(\/\/.*)?$/.test(l)) { end = i + 1; while (end < L.length - 1 && !L[end].startsWith(m[1] + '}')) end++; }
    fns.push({ name: m[2], start: i, end });
});
const show = (a, b, n) => { for (let i = a; i <= b && i < L.length; i++) console.log((i + 1) + ' ' + cut(L[i], n)); };
const inside = (i) => { const f = fns.filter((x) => x.start <= i && i <= x.end).pop(); return f ? f.name : '(top level)'; };
const [arg, ...rest] = process.argv.slice(2);
const range = arg && arg.match(/^(\d+)-(\d+)$/);
if (!arg) {
    for (const f of fns) console.log((f.start + 1) + ' +' + (f.end - f.start + 1) + ' ' + f.name);
} else if (range) {
    show(range[1] - 1, range[2] - 1, 400);
} else if (arg === '-s') {
    const text = rest.join(' ').toLowerCase();
    const hits = L.map((l, i) => i).filter((i) => text && L[i].toLowerCase().includes(text));
    for (const i of hits.slice(0, 40)) {
        const at = Math.max(0, L[i].toLowerCase().indexOf(text) - 60);
        console.log((i + 1) + ' ' + inside(i) + ': ' + cut(L[i].slice(at).trim(), 140));
    }
    console.log(hits.length + ' found' + (hits.length > 40 ? ', first 40 shown' : ''));
} else {
    const found = fns.filter((f) => f.name === arg);
    if (!found.length) {
        const like = fns.filter((f) => f.name.toLowerCase().includes(arg.toLowerCase())).map((f) => f.name);
        console.log('no function ' + arg + (like.length ? '; similar: ' + like.join(', ') : '; try -s ' + arg));
        process.exitCode = 1;
    }
    for (const f of found) {
        if (f.end - f.start < 150) { show(f.start, f.end, 400); continue; }
        console.log(arg + ' is lines ' + (f.start + 1) + '-' + (f.end + 1) + '. Outline (read a part with FROM-TO):');
        // First line of each comment in the outer levels, at most 60 of them.
        const base = L[f.start].match(/^ */)[0].length;
        let heads = [];
        for (let depth = 24; depth >= 4; depth -= 4) {
            heads = [];
            for (let i = f.start + 1; i < f.end; i++) {
                const c = L[i].match(/^( *)\/\//);
                if (c && c[1].length <= base + depth && !/^ *\/\//.test(L[i - 1])) heads.push(i);
            }
            if (heads.length <= 60) break;
        }
        for (const i of heads) console.log((i + 1) + ' ' + cut(L[i].trim().slice(2).trim(), 100));
    }
}
