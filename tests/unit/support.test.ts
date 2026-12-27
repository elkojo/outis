import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { ADDRESSES } from '../../src/support';

/** Bech32m (BIP 350), used by Zcash unified addresses. One wrong character fails. */
function bech32m(address: string): boolean {
  const at = address.lastIndexOf('1');
  const name = [...address.slice(0, at)].map((c) => c.charCodeAt(0));
  const data = [...address.slice(at + 1)].map((c) => 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'.indexOf(c));
  let sum = 1;
  for (const value of [...name.map((c) => c >> 5), 0, ...name.map((c) => c & 31), ...data]) {
    const top = sum >>> 25;
    sum = ((sum & 0x1ffffff) << 5) ^ value;
    [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3].forEach((g, i) => ((top >> i) & 1) && (sum ^= g));
  }
  return !data.includes(-1) && sum === 0x2bc830a3;
}

test('the addresses for support are whole', () => {
  expect(ADDRESSES.lightning.address).toMatch(/^[a-z0-9._-]+@[a-z0-9-]+\.[a-z]+$/);
  // Its own checksum needs Keccak, which Node.js lacks. It was checked by hand on 2026-12-27, this notices any change since.
  expect(ADDRESSES.monero.address).toMatch(/^8[1-9A-HJ-NP-Za-km-z]{94}$/);
  expect(createHash('sha256').update(ADDRESSES.monero.address).digest('hex')).toBe('856069fbf8e68fcba178959023d9422c9766120aa6699294cae20027380ad45e');
  expect(ADDRESSES.zcash.address).toMatch(/^u1/);
  expect(bech32m(ADDRESSES.zcash.address)).toBe(true);
  expect(bech32m(ADDRESSES.zcash.address.replace('cv', 'vc'))).toBe(false);
});
