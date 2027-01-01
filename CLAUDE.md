# Maintaining this script

- Never read `twitch-adblock.js` whole (about 130,000 tokens). `MAP.md` says where each topic is; `node tools/code.js NAME`
  prints one function and `node tools/code.js -s TEXT` searches. Changed a function's name or job? Fix `MAP.md` too.
- `twitch-adblock.js` on `main` is live: uBlock Origin downloads it directly. Treat every push to `main` as a release.
- Every release needs the owner's OK first, including fixes that pass all checks. Prepare it on a branch, send short
  patch notes in plain words (what changes, any risk, what was and was not tested), and push to `main` only after a yes
  to that version.
- This version is independent. Never copy the original project's file over ours. Read its commits,
  changelog and issues (and similar projects such as TTV-AB) for ideas, then port one change at a time after
  reading its code. Credit the source in the commit message.
- Before a push to `main`: `node tests/safety.js`, `node tests/numbering.js`, `node tests/report.js` and `node tests/slow-list.js` must pass, and `sh tests/behaviour.sh` must show no new failure
  other than a comparison between script variants.
- Changing the allowlist or counts in `tests/safety.js` (a new host, network call, login handling or code execution)
  needs the owner's approval first.
- Bump the version in the "loading" log line (line 41) and in `ReportVersion` with every release. Keep `ourTwitchAdSolutionsVersion`: it stops
  two such scripts running at once.
- uBlock ends the script at the first blank line and drops lines that start with `#` or `// `.
