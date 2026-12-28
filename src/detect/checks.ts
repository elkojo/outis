const digitsOf = (text: string) => text.replace(/\D/g, '');
const weighted = (digits: string, weights: number[]) => weights.reduce((sum, w, i) => sum + w * Number(digits[i]), 0);

/** Czech and Slovak birth number: a possible date, and from 1954 divisible by 11. */
export function birthNumber(value: string): boolean {
  const d = digitsOf(value);
  if (d.length !== 9 && d.length !== 10) return false;
  const month = Number(d.slice(2, 4));
  const day = Number(d.slice(4, 6));
  const realMonth = [0, 20, 50, 70].map((offset) => month - offset).find((m) => m >= 1 && m <= 12);
  if (!realMonth || day < 1 || day > 31) return false;
  const year = Number(d.slice(0, 2));
  if (d.length === 9) return year < 54;
  // Until 1985 numbers with a remainder of 10 were given the check digit 0.
  const rest = Number(d.slice(0, 9)) % 11;
  return rest % 10 === Number(d[9]);
}

export function companyNumber(value: string): boolean {
  const d = digitsOf(value);
  if (d.length !== 8) return false;
  return (11 - (weighted(d, [8, 7, 6, 5, 4, 3, 2]) % 11)) % 10 === Number(d[7]);
}

const BANKS = new Set(
  // Czech codes, then Slovak ones.
  ('0100 0300 0600 0710 0800 2010 2020 2060 2070 2100 2200 2220 2250 2260 2275 2600 2700 3030 3050 3060 3500 4000 4300 5500 5800 6000 ' +
    '6100 6200 6210 6300 6700 6800 7910 7950 7960 7970 7990 8030 8040 8060 8090 8150 8190 8198 8199 8200 8220 8230 8240 8250 8255 8265 ' +
    '8270 8280 8293 8299 8500 0200 0720 0900 1100 1111 3000 3100 5200 5600 5900 6500 7300 7500 7930 8020 8050 8100 8120 8130 8160 8170 ' +
    '8180 8320 8330 8360 8370 8390 8410 8420 8430 8440').split(' '),
);
export const knownBank = (code: string) => BANKS.has(code);

export function localAccount(value: string): boolean {
  const [account = '', bank = ''] = value.replace(/\s/g, '').split('/');
  const [prefix, base] = account.includes('-') ? account.split('-') : ['', account];
  const valid = (part: string) => weighted(part.padStart(10, '0'), [6, 3, 7, 9, 10, 5, 8, 4, 2, 1]) % 11 === 0;
  return knownBank(bank) && valid(prefix!) && valid(base!);
}

export function iban(value: string): boolean {
  const v = value.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(v)) return false;
  let rest = 0;
  for (const c of v.slice(4) + v.slice(0, 4)) for (const d of String(parseInt(c, 36))) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}

export function luhn(value: string): boolean {
  const d = digitsOf(value);
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    const n = Number(d[d.length - 1 - i]) * (i % 2 ? 2 : 1);
    sum += n > 9 ? n - 9 : n;
  }
  return d.length >= 13 && d.length <= 19 && sum % 10 === 0;
}

/** ISO 7064 MOD 11,10: German tax id and VAT number. */
function iso11(digits: string): boolean {
  let rest = 10;
  for (const d of digits.slice(0, -1)) rest = (((Number(d) + rest) % 10 || 10) * 2) % 11;
  return (11 - rest) % 10 === Number(digits.at(-1));
}
export function germanTaxId(value: string): boolean {
  const d = digitsOf(value);
  return d.length === 11 && d[0] !== '0' && iso11(d);
}
export function germanVat(value: string): boolean {
  const d = digitsOf(value);
  return d.length === 9 && d[0] !== '0' && iso11(d);
}

/** German pension insurance number, "65 021185 W 008": the letter counts as its place in the alphabet. */
export function germanInsurance(value: string): boolean {
  const v = value.replace(/\s/g, '').toUpperCase();
  if (!/^\d{8}[A-Z]\d{3}$/.test(v)) return false;
  const d = v.replace(/[A-Z]/, (c) => String(c.charCodeAt(0) - 64).padStart(2, '0'));
  const sum = [2, 1, 2, 5, 7, 1, 2, 1, 2, 1, 2, 1].reduce((s, w, i) => s + [...String(w * Number(d[i]))].reduce((a, b) => a + Number(b), 0), 0);
  return sum % 10 === Number(d.at(-1));
}

/** Austrian social insurance number, "1237 010180": the fourth digit checks the others. */
export function austrianInsurance(value: string): boolean {
  const d = digitsOf(value);
  return d.length === 10 && d[0] !== '0' && weighted(d, [3, 7, 9, 0, 5, 8, 4, 2, 1, 6]) % 11 === Number(d[3]);
}

/** Swiss AHV number, a bar code number that starts with 756. */
export function swissInsurance(value: string): boolean {
  const d = digitsOf(value);
  return /^756\d{10}$/.test(d) && weighted(d, [1, 3, 1, 3, 1, 3, 1, 3, 1, 3, 1, 3, 1]) % 10 === 0;
}
export function swissCompany(value: string): boolean {
  const d = digitsOf(value);
  return d.length === 9 && (11 - (weighted(d, [5, 4, 3, 2, 7, 6, 5, 4]) % 11)) % 11 === Number(d[8]);
}

/** Spanish DNI and NIE: the letter follows from the number. */
export function spanishId(value: string): boolean {
  const v = value.replace(/[^\dA-Z]/gi, '').toUpperCase().replace(/^[XYZ]/, (c) => String('XYZ'.indexOf(c)));
  return /^\d{8}[A-Z]$/.test(v) && 'TRWAGMYFPDXBNJZSQVHLCKE'[Number(v.slice(0, 8)) % 23] === v[8];
}
export function spanishCompany(value: string): boolean {
  const v = value.replace(/[^\dA-Z]/gi, '').toUpperCase();
  if (!/^[A-HJNP-SUVW]\d{7}[\dA-J]$/.test(v)) return false;
  let sum = 0;
  for (let i = 1; i <= 7; i++) {
    const n = Number(v[i]) * (i % 2 ? 2 : 1);
    sum += n > 9 ? n - 9 : n;
  }
  const check = (10 - (sum % 10)) % 10;
  return v[8] === String(check) || v[8] === 'JABCDEFGHI'[check];
}
export function spanishInsurance(value: string): boolean {
  const d = digitsOf(value);
  return d.length === 12 && Number(d.slice(0, 10)) % 97 === Number(d.slice(10));
}

/** Chilean RUT, "9.988.776-1", with K for ten. */
export function chileanId(value: string): boolean {
  const v = value.replace(/[^\dK]/gi, '').toUpperCase();
  if (!/^\d{7,8}[\dK]$/.test(v)) return false;
  const sum = [...v.slice(0, -1)].reverse().reduce((s, d, i) => s + Number(d) * (2 + (i % 6)), 0);
  return '0K987654321'[sum % 11] === v.at(-1);
}
export function argentineTaxId(value: string): boolean {
  const d = digitsOf(value);
  return /^(?:2[03457]|3[034])\d{9}$/.test(d) && (11 - (weighted(d, [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]) % 11)) % 11 === Number(d[10]);
}
export function colombianTaxId(value: string): boolean {
  const d = digitsOf(value);
  if (d.length !== 10) return false;
  const rest = weighted(d, [41, 37, 29, 23, 19, 17, 13, 7, 3]) % 11;
  return (rest < 2 ? rest : 11 - rest) === Number(d[9]);
}
export function mexicanAccount(value: string): boolean {
  const d = digitsOf(value);
  return d.length === 18 && [...d.slice(0, 17)].reduce((s, c, i) => s + ((Number(c) * [3, 7, 1][i % 3]!) % 10), Number(d[17])) % 10 === 0;
}
