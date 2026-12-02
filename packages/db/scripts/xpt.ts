// Reads SAS transport (XPORT v5) files, the format NHANES publishes in.
// Only what the food build needs: whole file in memory, named columns out.
import { readFile } from "node:fs/promises";

type Column = { name: string; numeric: boolean; length: number; offset: number };

/** IBM 370 floating point (big-endian, base 16, 7-bit exponent) to a JS number. NaN for SAS missing values. */
function ibm(buf: Buffer, at: number, length: number) {
  const first = buf[at]!;
  let mantissa = 0;
  let allZero = true;
  for (let i = 1; i < 8; i++) {
    const b = i < length ? buf[at + i]! : 0;
    if (b) allZero = false;
    mantissa = mantissa * 256 + b;
  }
  if (allZero) return first === 0 ? 0 : Number.NaN;
  const sign = first & 0x80 ? -1 : 1;
  const exponent = (first & 0x7f) - 64;
  return sign * (mantissa / 2 ** 56) * 16 ** exponent;
}

/** Rows of an XPORT file as objects keyed by column name. Only the named columns are read. */
export async function* readXpt(file: string, wanted: string[]): AsyncGenerator<Record<string, number | string>> {
  const buf = await readFile(file);
  const text = (at: number, n: number) => buf.toString("latin1", at, at + n);
  if (!text(0, 80).startsWith("HEADER RECORD*******LIBRARY")) throw new Error(`${file} is not an XPORT file`);
  // Library header (3 records), member header (4 records), then the NAMESTR header.
  let at = 80 * 3;
  const namestrLength = Number(text(at + 74, 4));
  at += 80 * 4;
  if (!text(at, 30).includes("NAMESTR")) throw new Error(`${file}: no NAMESTR header`);
  const count = Number(text(at + 54, 4));
  at += 80;
  const columns: Column[] = [];
  for (let i = 0; i < count; i++) {
    const n = at + i * namestrLength;
    columns.push({
      numeric: buf.readInt16BE(n) === 1,
      length: buf.readInt16BE(n + 4),
      name: text(n + 8, 8).trim(),
      offset: buf.readInt32BE(n + 84),
    });
  }
  at += Math.ceil((count * namestrLength) / 80) * 80;
  if (!text(at, 30).includes("OBS")) throw new Error(`${file}: no OBS header`);
  at += 80;
  const width = columns.reduce((sum, c) => sum + c.length, 0);
  const picked = wanted.map((w) => {
    const c = columns.find((x) => x.name === w);
    if (!c) throw new Error(`${file}: no column ${w}`);
    return c;
  });
  // The last record is padded with spaces to 80 bytes.
  for (; at + width <= buf.length; at += width) {
    if (buf.subarray(at, at + width).every((b) => b === 0x20)) break;
    const row: Record<string, number | string> = {};
    for (const c of picked) row[c.name] = c.numeric ? ibm(buf, at + c.offset, c.length) : text(at + c.offset, c.length).trim();
    yield row;
  }
}
