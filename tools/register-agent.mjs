// Register the Concordium Verified Agent in the CIS-8004 Agent Registry
// (testnet contract 12802) via the sign-ready payload from the MCP server.
// Submits an update-contract transaction signed by the agent account.
// Saves the tx hash to ~/.concordium/registry.json (chmod 600).
import fs from 'node:fs';
import {
  AccountAddress,
  buildBasicAccountSigner,
  CcdAmount,
  ConcordiumHdWallet,
  ContractAddress,
  Energy,
  Parameter,
  ReceiveName,
  Transaction,
  TransactionExpiry,
} from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient } from '@concordium/web-sdk/nodejs';
import { credentials } from '@grpc/grpc-js';

const PARAM_HEX =
  '015f00000068747470733a2f2f7261772e67697468756275736572636f6e74656e742e636f6d2f6261676173726976616e737961682f636f6e636f726469756d2d76657269666965642d6167656e742f6d61696e2f6167656e742d636172642e6a736f6e015900410d0e918cf5fd05920026b793cf88adb5b842dbc843e7b0a899ff0fd1650000000000';
const METADATA_HASH =
  '5900410d0e918cf5fd05920026b793cf88adb5b842dbc843e7b0a899ff0fd165';
const AGENT_URI =
  'https://raw.githubusercontent.com/bagasrivansyah/concordium-verified-agent/main/agent-card.json';

const seedHex = fs.readFileSync(`${process.env.HOME}/.concordium/seed-hex.txt`, 'utf8').trim();
const agentAddress = JSON.parse(
  fs.readFileSync(`${process.env.HOME}/.concordium/account.json`, 'utf8')
).address;
const wallet = ConcordiumHdWallet.fromHex(seedHex, 'Testnet');
const agentKey = wallet.getAccountSigningKey(0, 0, 0).toString('hex');
const agentSigner = buildBasicAccountSigner(agentKey);
const agentAddr = AccountAddress.fromBase58(agentAddress);

const grpc = new ConcordiumGRPCNodeClient(
  'grpc.testnet.concordium.com',
  20000,
  credentials.createSsl()
);
const nonceRes = await grpc.getNextAccountNonce(agentAddr);
console.log('agent nonce:', nonceRes.nonce.toString());
const nowSeconds = Math.floor(Date.now() / 1000);
const signable = Transaction.updateContract(
  {
    amount: CcdAmount.fromMicroCcd(0n),
    address: ContractAddress.create(12802, 0),
    receiveName: ReceiveName.fromString('CIS-8004.register'),
    message: Parameter.fromJSON(PARAM_HEX),
  },
  Energy.create(30000)
)
  .addMetadata({
    sender: agentAddr,
    nonce: nonceRes.nonce,
    expiry: TransactionExpiry.fromEpochSeconds(nowSeconds + 300),
  })
  .build();
const finalized = await Transaction.signAndFinalize(signable, agentSigner);
const txHash = await grpc.sendTransaction(finalized);
const txHashHex =
  typeof txHash === 'string' ? txHash : txHash.toString();
console.log('REGISTER TX HASH:', txHashHex);
fs.writeFileSync(
  `${process.env.HOME}/.concordium/registry.json`,
  JSON.stringify(
    {
      network: 'testnet',
      cis8004Contract: { index: 12802, subindex: 0 },
      agentUri: AGENT_URI,
      metadataHash: METADATA_HASH,
      registerTxHash: txHashHex,
      sender: agentAddress,
      submittedAt: new Date().toISOString(),
    },
    null,
    2
  ),
  { mode: 0o600 }
);
console.log('saved: ~/.concordium/registry.json');
process.exit(0);
