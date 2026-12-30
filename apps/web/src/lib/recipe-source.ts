export const MAX_SOURCE_LENGTH = 500;

/** A recipe source that is a web address, as a link and the site's name. Null for a cookbook, a person and the like. */
export function sourceLink(source: string) {
  const text = source.trim();
  if (!/^(https?:\/\/|www\.)\S+$/i.test(text)) return null;
  try {
    const url = new URL(/^www\./i.test(text) ? `https://${text}` : text);
    return { href: url.href, site: url.hostname.replace(/^www\./, "") };
  } catch {
    return null;
  }
}
