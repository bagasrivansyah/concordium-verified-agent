// Concordium Verified Agent — demo agent server (testnet).
//
// A minimal paid service: GET /quote returns a wisdom quote for 0.01 CCD,
// charged via the x402 "exact" scheme on Concordium testnet. The payment is
// sponsored (facilitator pays gas) and settled on-chain; after every
// successful settlement the agent writes an on-chain audit entry — a memo
// transfer to itself carrying the job id — so every job is traceable to the
// agent's owner account.
//
// Run:  CCD_SEED_HEX=... CCD_AGENT_ADDRESS=... CCD_SPONSOR_ADDRESS=... node server.mjs
// Keys are NEVER committed: they come from env vars only.
import { setGlobalDispatcher, ProxyAgent } from 'undici';

const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
if (proxy) setGlobalDispatcher(new ProxyAgent(proxy));

import express from 'express';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { x402Facilitator } from '@x402/core/facilitator';
import { paymentMiddleware, x402ResourceServer } from '@x402/express';
import { ExactConcordiumScheme as FacilitatorScheme } from '@x402/concordium/exact/facilitator';
import { ExactConcordiumScheme as ServerScheme } from '@x402/concordium/exact/server';
import {
  toConcordiumFacilitatorSigner,
  CONCORDIUM_TESTNET_CAIP2,
} from '@x402/concordium';
import {
  AccountAddress,
  buildBasicAccountSigner,
  CcdAmount,
  ConcordiumHdWallet,
  DataBlob,
  Transaction,
  TransactionExpiry,
} from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient } from '@concordium/web-sdk/nodejs';
import { credentials } from '@grpc/grpc-js';
import { QUOTES } from './quotes.mjs';

const PORT = Number(process.env.PORT || '4021');
const PRICE_MICRO_CCD = '10000'; // 0.01 CCD per quote
const JOBS_FILE = process.env.JOBS_FILE || './jobs.jsonl';

const seedHex = process.env.CCD_SEED_HEX;
const agentAddress = process.env.CCD_AGENT_ADDRESS;
const sponsorAddress = process.env.CCD_SPONSOR_ADDRESS;
if (!seedHex || !agentAddress || !sponsorAddress) {
  console.error('Missing env: CCD_SEED_HEX, CCD_AGENT_ADDRESS, CCD_SPONSOR_ADDRESS');
  process.exit(1);
}

const wallet = ConcordiumHdWallet.fromHex(seedHex, 'Testnet');
const agentKey = wallet.getAccountSigningKey(0, 0, 0).toString('hex');
const sponsorKey = wallet.getAccountSigningKey(0, 0, 1).toString('hex');
const agentSigner = buildBasicAccountSigner(agentKey);
const agentAddr = AccountAddress.fromBase58(agentAddress);
const sponsorAddr = AccountAddress.fromBase58(sponsorAddress);

// --- on-chain clients -------------------------------------------------------
const grpc = new ConcordiumGRPCNodeClient(
  'grpc.testnet.concordium.com',
  20000,
  credentials.createSsl()
);
const facilitatorSigner = toConcordiumFacilitatorSigner(sponsorAddress, sponsorKey, {
  host: 'grpc.testnet.concordium.com',
  port: 20000,
  useTls: true,
});

// --- facilitator (in-process, self-hosted) ----------------------------------
const facilitator = new x402Facilitator();
facilitator.register(
  CONCORDIUM_TESTNET_CAIP2,
  new FacilitatorScheme({ signer: facilitatorSigner })
);

// --- audit trail ------------------------------------------------------------

async function recordAuditJob({ payer, paymentTxHash, amount }) {
  const jobId = crypto
    .createHash('sha256')
    .update(`${paymentTxHash}|${payer}`)
    .digest('hex')
    .slice(0, 32);
  const memoText = `CVA-JOB ${jobId}`;
  const nonceRes = await grpc.getNextAccountNonce(agentAddr);
  const nowSeconds = Math.floor(Date.now() / 1000);
  const signable = Transaction.transfer({
    toAddress: agentAddr,
    amount: CcdAmount.fromMicroCcd(1n), // 1 microCCD to self, memo carries the job id
    memo: new DataBlob(new TextEncoder().encode(memoText).buffer),
  })
    .addMetadata({
      sender: agentAddr,
      nonce: nonceRes.nonce,
      expiry: TransactionExpiry.fromEpochSeconds(nowSeconds + 300),
    })
    .addSponsor(sponsorAddr)
    .build();
  const signed = await Transaction.sign(signable, agentSigner);
  const withSponsor = await facilitatorSigner.addSponsorSignature(Transaction.toJSON(signed));
  const auditTxHash = await facilitatorSigner.submitTransaction(withSponsor);
  const record = {
    jobId,
    payer,
    paymentTxHash,
    auditTxHash,
    amountMicroCCD: amount,
    memo: memoText,
    at: new Date().toISOString(),
  };
  fs.appendFileSync(JOBS_FILE, JSON.stringify(record) + '\n');
  console.log('[audit] job recorded:', JSON.stringify(record));
  return record;
}

// --- x402 resource server ---------------------------------------------------
const resourceServer = new x402ResourceServer({
  verify: facilitator.verify.bind(facilitator),
  settle: async (payload, requirements, ctx) => {
    const result = await facilitator.settle(payload, requirements, ctx);
    console.log('[settle] result:', JSON.stringify(result).slice(0, 600));
    try {
      const txHash =
        result?.transaction ?? result?.txHash ?? result?.transactionHash ?? null;
      // payer is in the settle result itself (result.payer); the raw payload
      // shape varies, so fall back through its possible locations.
      const payer =
        result?.payer ??
        payload?.sender ??
        payload?.payload?.sender ??
        'unknown';
      if (result?.success && txHash) {
        await recordAuditJob({ payer, paymentTxHash: txHash, amount: requirements?.amount });
      } else {
        console.log('[audit] skipped — settle not successful or no tx hash');
      }
    } catch (e) {
      console.error('[audit] failed (payment already settled):', e.message);
    }
    return result;
  },
  getSupported: async () => facilitator.getSupported(),
}).register(CONCORDIUM_TESTNET_CAIP2, new ServerScheme());

// --- HTTP app ---------------------------------------------------------------
const app = express();

app.get('/health', (_req, res) => res.json({ ok: true, network: 'testnet' }));
app.get('/', (_req, res) =>
  res.json({
    name: 'Concordium Verified Agent',
    network: 'testnet',
    owner: agentAddress,
    paidEndpoint: 'GET /quote — 0.01 CCD via x402 (exact scheme)',
    jobs: 'GET /jobs — settled jobs + on-chain audit transactions',
  })
);
app.get('/jobs', (_req, res) => {
  const jobs = fs.existsSync(JOBS_FILE)
    ? fs.readFileSync(JOBS_FILE, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
    : [];
  res.json({ jobs });
});

app.use(
  paymentMiddleware(
    {
      'GET /quote': {
        accepts: [
          {
            scheme: 'exact',
            price: { amount: PRICE_MICRO_CCD, asset: 'CCD' },
            network: CONCORDIUM_TESTNET_CAIP2,
            payTo: agentAddress,
          },
        ],
        description:
          'A verified wisdom quote from the Concordium Verified Agent. 0.01 CCD per quote, settled on Concordium testnet.',
        mimeType: 'application/json',
      },
    },
    resourceServer
  )
);

app.get('/quote', (req, res) => {
  const day = Math.floor(Date.now() / 86400000);
  const quote = QUOTES[day % QUOTES.length];
  // NOTE: the x402 middleware settles AFTER this handler runs, so the audit
  // record for THIS payment is not available yet here. The settled job
  // (payment tx + on-chain audit tx) is listed at GET /jobs right after
  // the paid call completes.
  res.json({
    quote,
    agent: {
      name: 'Concordium Verified Agent',
      owner: agentAddress,
      network: 'testnet',
      registry: 'CIS-8004 Agent Registry (testnet contract 12802)',
      price: '0.01 CCD per quote',
    },
    audit: 'GET /jobs — settled jobs with on-chain audit transactions',
  });
});

app.listen(PORT, () => {
  console.log(`Concordium Verified Agent listening on http://localhost:${PORT}`);
  console.log(`Paywalled: GET /quote — 0.01 CCD — payTo ${agentAddress}`);
  console.log(`Facilitator (sponsor): ${sponsorAddress}`);
});
