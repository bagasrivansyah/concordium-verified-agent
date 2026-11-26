// Verify on-chain state: block-item status for given tx hashes + balances.
// Usage: node verify-chain.mjs <txHash...>  (balances of all 3 accounts always printed)
import { ConcordiumGRPCNodeClient } from '@concordium/web-sdk/nodejs';
import { AccountAddress } from '@concordium/web-sdk';
import { credentials } from '@grpc/grpc-js';
import fs from 'node:fs';

const client = new ConcordiumGRPCNodeClient(
  'grpc.testnet.concordium.com',
  20000,
  credentials.createSsl()
);

for (const hash of process.argv.slice(2)) {
  try {
    const st = await client.getBlockItemStatus(hash);
    const kind = st.status ? Object.keys(st.status)[0] : 'unknown';
    console.log(`tx ${hash.slice(0, 16)}... status: ${kind}`);
  } catch (e) {
    console.log(`tx ${hash.slice(0, 16)}... ERROR: ${e.message}`);
  }
}
const addrs = {
  agent: JSON.parse(fs.readFileSync(`${process.env.HOME}/.concordium/account.json`, 'utf8')).address,
  sponsor: JSON.parse(fs.readFileSync(`${process.env.HOME}/.concordium/account-1.json`, 'utf8')).address,
  payer: JSON.parse(fs.readFileSync(`${process.env.HOME}/.concordium/account-2.json`, 'utf8')).address,
};
for (const [name, addr] of Object.entries(addrs)) {
  const info = await client.getAccountInfo(AccountAddress.fromBase58(addr));
  console.log(`${name} ${addr.slice(0, 12)}... balance: ${(Number(info.accountAmount.microCcdAmount) / 1e6).toFixed(6)} CCD`);
}
process.exit(0);
