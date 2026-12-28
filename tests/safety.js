// Release gate: fails if the script could not load in uBlock Origin, or gained a new way to
// send data out or run code. A failure means "a human or Claude must look", not "edit the list".
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'twitch-adblock.js'), 'utf8');
const errors = [];
const lines = src.split('\n');
if (lines[0] !== 'twitch-videoad.js text/javascript') errors.push('line 1 is not the uBlock resource header');
// uBlock ends a resource at the first blank line and drops lines starting with "#" or "// ".
const body = lines.slice(1).join('\n').replace(/\n+$/, '');
if (/^\s*$/m.test(body)) errors.push('blank line: uBlock would cut the script off there');
if (/^(#|\/\/ )/m.test(body)) errors.push('line uBlock would drop (starts with # or "// ")');
try { new vm.Script(body); } catch (e) { errors.push('does not parse: ' + e.message); }
const code = body.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
const HOSTS = new Set(['gql.twitch.tv', 'twitch.tv', 'usher.ttvnw.net', 'blocked-vod-ad.invalid']);
for (const m of code.matchAll(/(?:https?|wss?):\/\/([a-z0-9.-]+)/gi)) if (!HOSTS.has(m[1].toLowerCase())) errors.push('unknown host: ' + m[1]);
// Exact number of allowed uses. Any change needs a review and an update here in the same commit.
const COUNTS = { '\\beval\\(': 1, '\\bnew Function\\b': 0, '\\bimportScripts\\(': 0, 'new XMLHttpRequest\\b': 1, 'sendBeacon': 0,
    'new WebSocket': 0, 'new EventSource': 0, 'RTCPeerConnection': 0, 'document\\.cookie': 0, '\\batob\\(': 1, 'fromCharCode': 0,
    'innerHTML': 1, 'new Image\\b': 0, "'Authorization': AuthorizationHeader": 1, "url: 'https://gql\\.twitch\\.tv/gql'": 1 };
for (const [re, want] of Object.entries(COUNTS)) {
    const got = (code.match(new RegExp(re, 'g')) || []).length;
    if (got !== want) errors.push(re + ': expected ' + want + ', found ' + got);
}
if (/[\u200B-\u200F\u202A-\u202E\u2060-\u2069]/.test(src)) errors.push('hidden Unicode characters');
if (errors.length) { console.error(errors.map((e) => 'FAIL: ' + e).join('\n')); process.exit(1); }
console.log('safety checks passed');
