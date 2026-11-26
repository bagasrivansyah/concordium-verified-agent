# Demo — end-to-end evidence (testnet, 26 Nov 2026)

The agent was exercised **7 times** with real paid calls on Concordium testnet
(07:35–07:46 UTC). Every call: `402 → pay 0.01 CCD → 200 + quote → on-chain audit memo`.

## Demo video

`video/concordium-verified-agent-demo.mp4` — **113.6 s (1:54), 1920×1080, h264 + AAC**,
narrated in English (6 scenes: problem → registry → payment → audit → CCDExplorer
proof → path to production). Built from real terminal output and real CCDExplorer
screenshots; build scripts in `video/` (shoot-evidence.py, build-frames.py).

## How to reproduce

```bash
npm start            # agent on :4021
npm run demo         # paid client call
curl localhost:4021/jobs
```

## Settled jobs (all 0.01 CCD = 10,000 microCCD)

| # | jobId (first 16) | Payment tx | Audit tx |
|---|---|---|---|
| 1 | `398a75516cbbfdec` | [7476fc84…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=7476fc844fa209447be49aa5711980c014464b4f1277022a44d5e15657defa06) | [3f0cd759…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=3f0cd75931b009d92e883d5df1d5b86cb40827bb848d0ef3845e157f3cdb077d) |
| 2 | `f6db024aac70bbf6` | [e1059d4e…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=e1059d4e5cc3beabd7774b1cbe8233db465c1063da892e920f176ba36c783d1b) | [b8cfca26…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=b8cfca260a74acb1409d3781a65269fc358eb31918e923ba3bb54ed580a73015) |
| 3 | `4ddbb971c8ca2d96` | [8ed4ae0a…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=8ed4ae0a0b308aada769cfe49b0833bfb7ef9cfe44d37ddd41e542cb2bb92b9a) | [6c58fa24…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=6c58fa243edbde227f2379041f1a7bfd269467db2b8af77dfb03adcb8c446163) |
| 4 | `e5f59e5bbfa31f84` | [791148e2…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=791148e28f92fc384137f83e5268f6a390c1c03dfd62b54c371c24bea129b7bf) | [5b99861f…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=5b99861f303479ea717d7a4da4ff5cf7b3c779c5424f73bd1da82b4a747eb1fc) |
| 5 | `bf8d113b1e53b64e` | [acf77aa0…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=acf77aa0a61e4f3e0be3abd1c58425286ce6a3084cff3afe139e96ccdeb04139) | [cdc30999…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=cdc30999dfcafe31e1a1f8d2771c45d12e375bc63a2c9fcff17f9bc485308133) |
| 6 | `d357de18d8a47aaa` | [0daf0735…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=0daf07358b88baa8982647afa89d2f42cef2e52baf8312e94fcce35a95a9ea85) | [972f0418…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=972f0418ab1d402f92d3c54fab1f0d173004ee03572dd629c45f08d1e2d379db) |
| 7 | `caa0661d07b62dfa` | [82a62008…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=82a62008d4168ceb66632f83c973290337bda7d9f47fe2e9370142adf0fd60ac) | [4bd0f6b5…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=4bd0f6b57b3ff13f78148155c1210467f18e40dc000975aa3bb1051b4cdb06e2) |

Full records (jobId, payer, both tx hashes, memo, timestamp) are in `agent/jobs.jsonl`
at runtime; the same list is served live at `GET /jobs`.

**Balances corroborate the flow** (verified 26 Nov 07:39 UTC, after 6 calls):
agent `20,000.060000 CCD` (+0.06 = 6 × 0.01), payer `19,999.940000 CCD` (−0.06),
sponsor `19,935.359334 CCD` (gas for sponsored payment + audit transactions).
Call #7 added one more +0.01 CCD to the agent (07:46 UTC).

## Registry events (CIS-8004 contract 12802, testnet)

| Event | Token | Tx | Block |
|---|---|---|---|
| Register (Mint + Registered + AgentWalletSet) | **1514** (canonical) | [d087fcef…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=d087fcef37d81efc91af90f44a899b6499442c55336fc49e92bc42e88cfc6816) | 51310102 |
| Revoke (duplicate from a retried submit) | 1515 | [6f823333…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=6f823333345c26a1b8de04116adade75cb49411d1ec7fc8e42e8c6e82b5d087b) | — |
| setAgentURI (pin card hash `9773c752…`) | 1514 | [7b8b1dea…](https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=7b8b1deaf17b0e01bb030d341966a0102723f243ea002a5c56b78fc99a61c4ca) | — |

Registry status at submission: token **1514 Active**, token **1515 Revoked**.
Badge check: https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9YJY7vGJzz77VkQFFw

## What the client sees

```
$ npm run demo
HTTP 402 -> payment required: 0.01 CCD (exact, ccd:4221332d34e1694168c2a0c0b3fd0f27)
Payment settled: 0daf07358b88baa8982647afa89d2f42cef2e52baf8312e94fcce35a95a9ea85
HTTP 200
quote: "A verified agent does not ask you to trust its words — it shows you its receipts."
audit: GET /jobs  (job d357de18d8a47aaa7e3286faf3ea7a81)
```

The quote rotates daily from the 7 deterministic quotes in `agent/quotes.mjs`.
