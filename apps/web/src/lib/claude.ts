/**
 * A link that opens Claude's "Add custom connector" form with 1stPlate filled
 * in. Null when Claude can't reach this copy: it connects from the internet.
 */
export function claudeConnectUrl(mcpUrl: string | null) {
  if (!mcpUrl) return null;
  const { protocol, hostname } = new URL(mcpUrl);
  const local = !hostname.includes(".") || /^[\d.]+$/.test(hostname) || /\.(local|internal|localhost|lan)$/.test(hostname);
  if (protocol !== "https:" || local) return null;
  const query = new URLSearchParams({ modal: "add-custom-connector", connectorName: "1stPlate", connectorUrl: mcpUrl });
  return `https://claude.ai/customize/connectors?${query}`;
}
