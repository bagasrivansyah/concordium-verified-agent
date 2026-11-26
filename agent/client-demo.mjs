// Demo payer client for the Concordium Verified Agent.
// Calls GET /quote twice through @x402/fetch: the first call gets a 402,
// the client builds + signs the sponsored payment automatically, and the
// retry returns the paid quote. Prints the payment status + tx hash.
//
// Run: CCD_SEED_HEX=... CCD_PAYER_ADDRESS=... node client-demo.mjs [URL]
// NOTE: no ProxyAgent dispatcher here on purpose — the resource server is on
// localhost (direct fetch), while the Concordium gRPC calls inside the x402
// client scheme use @grpc/grpc-js, which reads the proxy env vars itself.
import { wrapFetchWithPayment, x402HTTPClient } from '@x402/fetch';
import { x402Client } from '@x402/core/client';
import { ExactConcordiumScheme } from '@x402/concordium/exact/client';
import {
  AccountAddress,
  buildBasicAccountSigner,
  ConcordiumHdWallet,
} from '@concordium/web-sdk';

const seedHex = process.env.CCD_SEED_HEX;
const payerAddress = process.env.CCD_PAYER_ADDRESS;
const url = process.argv[2] || 'http://localhost:4021/quote';
if (!seedHex || !payerAddress) {
  console.error('Missing env: CCD_SEED_HEX, CCD_PAYER_ADDRESS');
  process.exit(1);
}

const wallet = ConcordiumHdWallet.fromHex(seedHex, 'Testnet');
const payerKey = wallet.getAccountSigningKey(0, 0, 2).toString('hex');
const signer = {
  accountAddress: AccountAddress.fromBase58(payerAddress),
  signer: buildBasicAccountSigner(payerKey),
};

// spendControls disabled via setter (the constructor takes a selector fn,
// not a config object): the default allow-list only knows EVM default
// assets; CCD is a non-default asset for this client. Demo-only setting.
const client = new x402Client();
client.setSpendControls(false);
client.register('ccd:*', new ExactConcordiumScheme(signer));
const fetchWithPayment = wrapFetchWithPayment(fetch, client);
const httpClient = new x402HTTPClient(client);

console.log('GET', url, 'as payer', payerAddress);
const res = await fetchWithPayment(url);
const result = await httpClient.processResponse(res);
console.log('HTTP status:', res.status);
console.log('payment status:', result.paymentStatus);
console.log('body:', JSON.stringify(result.body, null, 2));
if (result.header) console.log('payment header:', JSON.stringify(result.header, null, 2));

// Audit trail: the server records every settled job on-chain (memo transfer)
// and lists it at GET /jobs. Show the job matching this payment.
if (result.header?.transaction) {
  const jobsRes = await fetch(url.replace(/\/quote.*$/, '/jobs'));
  const jobsBody = await jobsRes.json();
  const job = (jobsBody.jobs || []).find((j) => j.paymentTxHash === result.header.transaction);
  console.log('audit job:', JSON.stringify(job, null, 2));
}
process.exit(0);
