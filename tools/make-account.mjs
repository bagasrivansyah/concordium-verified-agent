// Build a Concordium testnet account (first credential deployment) from the
// testnet identity already obtained. LOCAL computation only — no network.
// Reads secrets from ~/.concordium/ (chmod 600), NEVER prints them.
// Outputs: account address + serialized signed credential-deployment bytes
// (saved to ~/.concordium/credential-deployment.hex) for submission via curl.
import fs from 'node:fs';
import {
  ConcordiumHdWallet,
  createCredentialPayload,
  getAccountAddress,
  signCredentialTransaction,
  serializeCredentialDeploymentPayload,
  serializeCredentialDeploymentTransactionForSubmission,
  getCredentialDeploymentTransactionHash,
  TransactionExpiry,
} from '@concordium/web-sdk';

const HOME = process.env.HOME;
const seedHex = fs.readFileSync(`${HOME}/.concordium/seed-hex.txt`, 'utf8').trim();
const idObjFile = JSON.parse(fs.readFileSync(`${HOME}/.concordium/id-object.json`, 'utf8'));
const idObject = idObjFile.identityObject.value; // IdentityObjectV1
const globalContext = JSON.parse(fs.readFileSync('/tmp/global.json', 'utf8')).value;
const ipInfos = JSON.parse(fs.readFileSync(`${HOME}/.concordium/ip-info.json`, 'utf8'));
const ip0 = ipInfos.find((p) => p.ipInfo.ipIdentity === 0);
if (!ip0) throw new Error('IP 0 not found in ip-info.json');

const CRED_NUMBER = Number(process.env.CRED_NUMBER || '0');
const SUFFIX = CRED_NUMBER === 0 ? '' : `-${CRED_NUMBER}`;
const wallet = ConcordiumHdWallet.fromHex(seedHex, 'Testnet');
const signingKey = wallet.getAccountSigningKey(0, 0, CRED_NUMBER); // (ipIndex, identityIndex, credCounter)
const publicKey = wallet.getAccountPublicKey(0, 0, CRED_NUMBER);

const expiry = TransactionExpiry.futureMinutes(30);
const payload = createCredentialPayload(
  {
    ipInfo: ip0.ipInfo,
    globalContext,
    arsInfos: ip0.arsInfos,
    idObject,
    revealedAttributes: [],
    credNumber: CRED_NUMBER,
    seedAsHex: seedHex,
    net: 'Testnet',
    identityIndex: 0,
  },
  expiry
);

console.log('payload keys:', Object.keys(payload).join(', '));
console.log('unsignedCdi keys:', Object.keys(payload.unsignedCdi).join(', '));
const credId = payload.unsignedCdi.credId;
console.log('credId:', credId);
const address = getAccountAddress(credId);
console.log('ACCOUNT ADDRESS:', address.address ?? address);
// sanity: payload credential public key must match the HdWallet-derived key
const keysObj = payload.unsignedCdi.credentialPublicKeys?.keys ?? {};
const payloadPubKey = keysObj[0]?.verifyKey ?? keysObj['0']?.verifyKey;
console.log('payload pubkey:', typeof payloadPubKey === 'string' ? payloadPubKey : JSON.stringify(payloadPubKey));
console.log('wallet pubkey :', publicKey.toString('hex'));
console.log('pubkey match:', (typeof payloadPubKey === 'string' ? payloadPubKey : payloadPubKey?.verifyKey) === publicKey.toString('hex'));

const signature = await signCredentialTransaction(payload, signingKey.toString('hex'));
console.log('signature len:', signature.length);
// NOTE: serializeCredentialDeploymentPayload returns only the payload, NOT the
// full block item. The chain expects the full transaction (with expiry) from
// serializeCredentialDeploymentTransactionForSubmission.
const serialized = serializeCredentialDeploymentTransactionForSubmission(payload, [signature]);
// Also save the raw payload (serializeCredentialDeploymentPayload) — the chain
// API wants it inside a structured CredentialDeployment message (field 2),
// NOT as rawBlockItem. And the expiry epoch seconds for that message.
const rawPayload = serializeCredentialDeploymentPayload([signature], payload);
const expiryEpochSeconds = Number(payload.expiry.expiryEpochSeconds);
console.log('serialized bytes:', serialized.length);
const txHash = getCredentialDeploymentTransactionHash(payload, [signature]);
console.log('tx hash:', txHash);

fs.writeFileSync(`${HOME}/.concordium/credential-deployment${SUFFIX}.hex`, serialized.toString('hex'), { mode: 0o600 });
fs.writeFileSync(`${HOME}/.concordium/credential-deployment-payload${SUFFIX}.hex`, rawPayload.toString('hex'), { mode: 0o600 });
console.log('raw payload bytes:', rawPayload.length, '| expiry epoch seconds:', expiryEpochSeconds);
fs.writeFileSync(
  `${HOME}/.concordium/account${SUFFIX}.json`,
  JSON.stringify({ address: address.address ?? address, credId, credNumber: CRED_NUMBER, identityIndex: 0, ipIdentity: 0, txHash, expiryEpochSeconds, createdAt: new Date().toISOString() }, null, 2),
  { mode: 0o600 }
);
console.log(`saved: ~/.concordium/credential-deployment${SUFFIX}.hex + credential-deployment-payload${SUFFIX}.hex + account${SUFFIX}.json`);
