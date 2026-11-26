// Generic CIS-8004 contract call (update contract 12802) on testnet.
// Usage: node call-contract.mjs <receiveName> <parameterHex> [energy]
//   e.g. node call-contract.mjs CIS-8004.revoke <hex> 30000
// Prints the tx hash; saves it to ~/.concordium/last-contract-call.json.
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

const [receiveName, paramHex, energyStr] = process.argv.slice(2);
if (!receiveName || !paramHex) {
  console.error('Usage: node call-contract.mjs <receiveName> <parameterHex> [energy]');
  process.exit(1);
}
const energy = Number(energyStr || '30000');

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
const nowSeconds = Math.floor(Date.now() / 1000);
const signable = Transaction.updateContract(
  {
    amount: CcdAmount.fromMicroCcd(0n),
    address: ContractAddress.create(12802, 0),
    receiveName: ReceiveName.fromString(receiveName),
    message: Parameter.fromJSON(paramHex),
  },
  Energy.create(energy)
)
  .addMetadata({
    sender: agentAddr,
    nonce: nonceRes.nonce,
    expiry: TransactionExpiry.fromEpochSeconds(nowSeconds + 300),
  })
  .build();
const finalized = await Transaction.signAndFinalize(signable, agentSigner);
const txHash = await grpc.sendTransaction(finalized);
const txHashHex = typeof txHash === 'string' ? txHash : txHash.toString();
console.log('TX HASH:', txHashHex);
fs.writeFileSync(
  `${process.env.HOME}/.concordium/last-contract-call.json`,
  JSON.stringify(
    { receiveName, parameterHex: paramHex, energy, txHash: txHashHex, sender: agentAddress, at: new Date().toISOString() },
    null,
    2
  ),
  { mode: 0o600 }
);
process.exit(0);
