#!/usr/bin/env python3
"""Submit a signed credential-deployment payload to Concordium testnet via
gRPC-web (curl). Usage: submit-credential.py [SUFFIX]  ('' for account 0).
Reads ~/.concordium/account{suffix}.json + credential-deployment-payload{suffix}.hex.
Prints the tx hash; exits 0 only when the node accepts (grpc-status 0)."""
import json
import os
import struct
import subprocess
import sys

HOME = os.environ["HOME"]
SUFFIX = sys.argv[1] if len(sys.argv) > 1 else ""


def varint(n):
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            out.append(b | 0x80)
        else:
            out.append(b)
            break
    return bytes(out)


def field_bytes(no, data):
    return bytes([(no << 3) | 2]) + varint(len(data)) + data


acct = json.load(open(f"{HOME}/.concordium/account{SUFFIX}.json"))
expiry = acct["expiryEpochSeconds"]
payload = bytes.fromhex(
    open(f"{HOME}/.concordium/credential-deployment-payload{SUFFIX}.hex").read().strip()
)

tt = b"\x08" + varint(expiry)  # TransactionTime{value}
cd = field_bytes(1, tt) + field_bytes(2, payload)  # CredentialDeployment
msg = field_bytes(2, cd)  # SendBlockItemRequest.credential_deployment
frame = b"\x00" + struct.pack(">I", len(msg)) + msg
open("/tmp/sbi-frame.bin", "wb").write(frame)

curl = subprocess.run(
    [
        "curl", "-s", "-i", "--max-time", "60", "-X", "POST",
        "https://grpc.testnet.concordium.com:20000/concordium.v2.Queries/SendBlockItem",
        "-H", "Content-Type: application/grpc-web+proto",
        "-H", "Accept: application/grpc-web+proto",
        "-H", "X-Grpc-Web: 1",
        "--data-binary", "@/tmp/sbi-frame.bin",
        "-o", "/tmp/sbi-out.bin",
    ],
    capture_output=True,
    text=True,
)
raw = open("/tmp/sbi-out.bin", "rb").read()
idx = None
for i in range(len(raw) - 5):
    if raw[i] in (0x00, 0x80) and struct.unpack(">I", raw[i + 1:i + 5])[0] < 200:
        idx = i
        break
tx_hash = None
status = None
if idx is not None:
    body = raw[idx:]
    i = 0
    while i < len(body):
        flag = body[i]
        ln = struct.unpack(">I", body[i + 1:i + 5])[0]
        p = body[i + 5:i + 5 + ln]
        if flag == 0x00 and p and p[0] == 0x0A:
            tx_hash = p[2:2 + p[1]].hex()
        if flag == 0x80:
            status = p.decode("utf-8", "replace")
        i += 5 + ln
print("address:", acct["address"])
print("expected tx hash:", acct["txHash"])
print("returned tx hash:", tx_hash)
print("trailers:", status)
if tx_hash and tx_hash == acct["txHash"]:
    print("ACCEPTED")
    sys.exit(0)
print("NOT ACCEPTED — raw headers:")
print(raw[:800].decode("utf-8", "replace"))
sys.exit(1)
