# Concordium Verified Agent

A minimal **paid agent** on Concordium **testnet**: it serves a verified wisdom quote for **0.01 CCD** per call via the **x402 "exact" payment scheme**, is registered in the **CIS-8004 Agent Registry** with a **Verified by Concordium badge**, and records **every settled job on-chain** so each job is traceable to the agent owner.

Built for the Encode × Concordium hackathon — challenge *"Make your Agents Accountable with Concordium"* (Checkpoint 2/2, final submission).

## Live proof (testnet)

| Item | Link |
|---|---|
| Agent Registry entry (token **1514**, Active) | https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9YJY7vGJzz77VkQFFw |
| Register transaction | https://testnet.ccdscan.io/?dcount=1&dentity=transaction&dhash=d087fcef37d81efc91af90f44a899b6499442c55336fc49e92bc42e88cfc6816 |
| Registry contract (CIS-8004, index 12802) | https://testnet.ccdscan.io/?dcount=1&dentity=contract&daddress=12802 |
| Agent account (payTo / registry owner) | https://testnet.ccdscan.io/?dcount=1&dentity=account&daddress=43JZTBYtNQmzy9JfG8x7TyTo5hdLhvYd4HR1x4HLyCBpfgTZkt |
| Agent card (ERC-8004) | [agent-card.json](agent-card.json) — SHA-256 `9773c752adf47480011471ed0b3b5ac73b06083fe8f93e9694f94f070a0bcbe0` |

## What it does

```
Client                          Agent (this repo)                 Concordium testnet
  |  GET /quote                      |                                  |
  |--------------------------------->|                                  |
  |  402 Payment Required            |                                  |
  |  (x402, 0.01 CCD exact)          |                                  |
  |<---------------------------------|                                  |
  |  Payment (signed, sponsored tx)  |                                  |
  |--------------------------------->|  verify + settle                 |
  |                                  |--------------------------------->|
  |                                  |  0.01 CCD payer -> agent         |
  |                                  |  audit memo tx (job id)          |
  |  200 + quote + payment tx hash   |--------------------------------->|
  |<---------------------------------|                                  |
```

1. **Call** — the client requests `GET /quote`.
2. **Charge** — the server answers `402 Payment Required` with an x402 payment request: 0.01 CCD, "exact" scheme, network `ccd:4221332d34e1694168c2a0c0b3fd0f27` (testnet), payTo = the agent account.
3. **Pay** — the client signs the payment. The transaction is **sponsored**: a facilitator account pays the gas and submits it, so the payer only signs.
4. **Serve** — after settlement the server returns the quote, the payment transaction hash, and a pointer to the audit record.
5. **Audit** — the server submits a memo transfer (agent → agent, 1 microCCD) carrying `CVA-JOB <jobId>` and appends the record to `agent/jobs.jsonl`. `jobId = sha256(paymentTxHash | payer)[0:32]`. Anyone can find the job on CCDExplorer from the payment hash alone.

Seven paid calls were settled end-to-end during development (see [DEMO.md](DEMO.md)).

## Concordium components used

| Component | How it is used |
|---|---|
| **Concordium ID** | The agent owner identity was issued by testnet Identity Provider 0 via the ID service; all three accounts (agent, sponsor, payer) derive from it. No real personal data — test identity attributes only. |
| **Agent Registry + Verified badge** | The agent is registered as CIS-8004 token **1514** (contract 12802, testnet), with the ERC-8004 agent card at `agent-card.json` and its SHA-256 pinned on-chain via `setAgentURI`. The "Verified by Concordium" badge check link is in the table above. |
| **x402 payments** | `@x402/concordium` "exact" scheme, self-hosted facilitator (the public x402.org facilitator does not support Concordium). Price 0.01 CCD per quote. |
| **Sponsored transactions** | The facilitator (sponsor account) adds its signature and submits the payment and audit transactions, paying gas — the payer only signs. |
| **Agent Registry MCP server** | Used to build the agent card, the register / revoke / setAgentURI payloads, and to verify registration (`agents_by_owner`, `agent_of`, `is_active`). |

## Accounts (testnet, faucet-funded 20,000 CCD each)

| Role | Address |
|---|---|
| **Agent** (payTo, registry owner, cred 0) | `43JZTBYtNQmzy9JfG8x7TyTo5hdLhvYd4HR1x4HLyCBpfgTZkt` |
| **Sponsor / facilitator** (pays gas, cred 1) | `3wRAoTdfwwFUp21qUdJHM71gQtDd7NueL38Go7JPUAw3LPFnRZ` |
| **Payer / demo client** (cred 2) | `4BzPJWcTZjCgsSSfDc37bJ2nVyYjoJfo6awKqq1s3LJYV9zp17` |

All three accounts were created from one test identity with `tools/make-account.mjs` + `tools/submit-credential.py` (see `tools/`). Keys/seeds are **never** committed — they live outside the repo.

## Run it yourself

Prerequisites: Node.js ≥ 22, testnet CCD in the three accounts above (faucet: `PUT https://wallet-proxy.testnet.concordium.com/v0/testnetGTUDrop/{address}`).

```bash
npm install

# 1. Start the agent (port 4021)
CCD_SEED_HEX=<hex seed> \
CCD_AGENT_ADDRESS=43JZTBYtNQmzy9JfG8x7TyTo5hdLhvYd4HR1x4HLyCBpfgTZkt \
CCD_SPONSOR_ADDRESS=3wRAoTdfwwFUp21qUdJHM71gQtDd7NueL38Go7JPUAw3LPFnRZ \
npm start

# 2. In another terminal, run the paid demo (payer = account 2)
CCD_SEED_HEX=<hex seed> \
CCD_AGENT_ADDRESS=43JZTBYtNQmzy9JfG8x7TyTo5hdLhvYd4HR1x4HLyCBpfgTZkt \
CCD_SPONSOR_ADDRESS=3wRAoTdfwwFUp21qUdJHM71gQtDd7NueL38Go7JPUAw3LPFnRZ \
npm run demo

# 3. Check the audit trail
curl http://localhost:4021/jobs
```

`CCD_SEED_HEX` is the 128-hex-char seed of the HD wallet that owns all three accounts (derive with `ConcordiumHdWallet.fromHex(seed, 'Testnet')`, cred counters 0/1/2).

## Verify on-chain

```bash
# Balances, nonces and the last payment/audit transactions
node tools/verify-chain.mjs

# Registry: agent_of 1514 should be Active with metadata hash
# 9773c752adf47480011471ed0b3b5ac73b06083fe8f93e9694f94f070a0bcbe0
curl -s -X POST https://agent-registry-mcp.concordium.com/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"agent_of","arguments":{"token_id":"1514","network":"testnet"}}}'
```

## Repo structure

```
agent-card.json          ERC-8004 agent card (token 1514, hash pinned on-chain)
agent/
  server.mjs             Express agent: /quote (x402), /jobs, /health
  client-demo.mjs        Paid demo client (x402/fetch + Concordium scheme)
  quotes.mjs             7 deterministic daily quotes
tools/
  make-account.mjs       Create a testnet account from the HD wallet (cred 0/1/2)
  make-identity-request.cjs  Build a testnet identity request (web-sdk WASM)
  submit-credential.py   Submit a credential deployment via gRPC-web (curl)
  register-agent.mjs     Submit the CIS-8004.register call
  call-contract.mjs      Generic CIS-8004 contract call (revoke, setAgentURI, …)
  verify-chain.mjs       On-chain verification of accounts + demo transactions
DEMO.md                  Full demo transcript + transaction evidence
```

## Path to production

1. **Mainnet identity + accounts** — real Concordium ID for the owner, mainnet CCD, same HD-wallet derivation.
2. **Real service, same shell** — swap the quote for a real paid micro-service (e.g. a verified data lookup); the x402 + registry + audit plumbing does not change.
3. **Hosted facilitator** — run the facilitator as a separate service with its own key management; rate-limit and allow-list callers.
4. **Pricing + policy** — per-skill pricing in the agent card, spend controls, and a revoke path (already exercised: duplicate token 1515 was revoked on testnet).
5. **Badge + discovery** — publish the "Verified by Concordium" badge on the service page; register additional skills as they ship.

## License

MIT — see [LICENSE](LICENSE).
