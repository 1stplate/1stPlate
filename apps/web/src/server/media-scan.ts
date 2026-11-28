import "server-only";

/**
 * Scanning uploads against known child sexual abuse material (CSAM) hash
 * lists, before anything is stored or served.
 *
 * A service that hosts other people's images must do this, and US law
 * (18 U.S.C. § 2258A) requires a report to NCMEC's CyberTipline on a match,
 * with the material preserved for a year. On a match the photo is stored as
 * `quarantined` (never served, hidden from its owner) and the account is put
 * under legal hold; the report itself is made by a person, from the admin
 * area.
 *
 * No scanner is wired in yet: it needs an approved provider (Cloudflare's
 * CSAM Scanning Tool, Microsoft PhotoDNA, Thorn Safer) and NCMEC
 * registration. Until then `MEDIA_SCAN_REQUIRED=1`, set on the hosted
 * instance, keeps uploads switched off there. Desktop and self-hosted copies
 * store photos on their owner's own machine and don't scan.
 */
export type ScanResult = { match: false } | { match: true; provider: string; reference: string };

export interface MediaScanner {
  readonly name: string;
  scan(image: Uint8Array, contentType: string): Promise<ScanResult>;
}

/** Whether this instance must scan every upload (the hosted instance). */
export const scanRequired = () => process.env.MEDIA_SCAN_REQUIRED?.trim() === "1";

/** The configured scanner. None exist yet; a provider integration returns one here. */
export function mediaScanner(): MediaScanner | null {
  return null;
}
