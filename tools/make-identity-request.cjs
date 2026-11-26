const fs = require('fs');
const os = require('os');
const bip39 = require('bip39');
const { createIdentityRequest } = require('@concordium/web-sdk');
const dir = os.homedir() + '/.concordium';
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
// Fresh 24-word mnemonic (stored only, NEVER printed). The SDK wants the 128-hex-char seed.
const mnemonic = bip39.generateMnemonic(256);
const seedHex = bip39.mnemonicToSeedSync(mnemonic).toString('hex');
fs.writeFileSync(dir + '/seed.txt', mnemonic + '\n', { mode: 0o600 });
fs.writeFileSync(dir + '/seed-hex.txt', seedHex + '\n', { mode: 0o600 });
const sanitize = (s) => String(s).split(mnemonic).join('[SEED]').split(seedHex).join('[SEEDHEX]');
try {
  const globalJson = JSON.parse(fs.readFileSync('/tmp/global.json', 'utf8'));
  const globalContext = globalJson.value;
  const ips = JSON.parse(fs.readFileSync('/tmp/ip_info_v1.json', 'utf8'));
  const ip0 = ips.find((x) => x.ipInfo.ipIdentity === 0);
  const arsInfos = ip0.arsInfos;
  const req = createIdentityRequest({
    ipInfo: ip0.ipInfo,
    globalContext,
    arsInfos,
    arThreshold: Math.min(Object.keys(arsInfos).length - 1, 255),
    seed: seedHex,
    net: 'Testnet',
    identityIndex: 0,
  });
  fs.writeFileSync(dir + '/id-object-request.json', JSON.stringify(req, null, 2), { mode: 0o600 });
  const params = new URLSearchParams({
    scope: 'identity',
    response_type: 'code',
    redirect_uri: 'ConcordiumRedirectToken',
    state: JSON.stringify({ idObjectRequest: req }),
  });
  const url = ip0.metadata.issuanceStart + '?' + params.toString();
  fs.writeFileSync(dir + '/issuance-url.txt', url, { mode: 0o600 });
  console.log('REQUEST OK');
  console.log('request top-level keys:', Object.keys(req).join(','));
  console.log('issuance base:', ip0.metadata.issuanceStart);
  console.log('url length:', url.length);
} catch (e) {
  console.log('REQUEST FAILED:', sanitize(e && e.message ? e.message : e).slice(0, 200));
  process.exit(1);
}
