# ScamCheck X — Break the Feed MVP

**Before you connect your wallet, check the handle.**

Paste any X handle → risk score 0–100 with explained signals → shareable warning card for X.
Built for Mindcase "Break the Feed" (top-10 tools by real users share $5,000; submit public link by Jan 17, 23:59 PT).

## Why this angle
434 generic lead-gen/LinkedIn tools will fight each other. Crypto users get DM'd by fake
"official support / airdrop claim" accounts daily — checking one takes 5 seconds, and every
result is a postable warning card that brings the next user. The share loop is the growth engine.

## How it works (3 Mindcase calls per check, cached 10 min)
1. `POST /v1/data/twitter/profiles/run?wait=true` — profile, age, followers, verified, bio links
2. `POST /v1/data/twitter/tweets/run?wait=true` (`inputs:[handle]`, 30 posts) — wallet-bait / drainer-link posts
3. `POST /v1/data/twitter/tweets/run?wait=true` (query `@handle (scam OR rug OR drainer…)`) — community complaints

Scoring (`lib/score.js`): impersonation handle patterns, account age, follow-farming ratio,
suspicious TLD/shortener links, connect/claim/validate-wallet language, complaint volume.
Negative points for verified/established/large accounts. Verdict is a risk signal, never "safe".

Cost control: 10-min cache per handle, 10 checks/min/IP rate limit, 30-row caps
(~$0.0005 profile + 60 × $0.00025 tweets ≈ **$0.016/check worst case** → $20 credits ≈ 1,200+ checks).

## Run
```bash
node server.js            # demo mode (labelled DEMO DATA) until key is set
MINDCASE_API_KEY=... node server.js   # live mode
npm test
```
Zero dependencies, Node ≥18.

## Go live checklist
1. Join at mindcase.co/break-the-feed with X account, claim $20 credits, copy API key.
2. Deploy (Render free tier: `render.yaml` included; or Railway/Fly/VPS) with
   `MINDCASE_API_KEY` as a server-side env var — never in frontend/chat.
3. Verify one live check of a known handle + one fake-looking handle; confirm fields map
   (normalizer tolerates multiple field-name variants, but confirm against real payload).
4. Submit the public URL on the Break the Feed page before Jan 17, 23:59 PT.
5. Launch post: check 3 real impersonator accounts live, post the warning cards, pin the tool.
