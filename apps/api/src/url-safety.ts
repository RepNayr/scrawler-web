import dns from "node:dns/promises";
import net from "node:net";

export function isPrivateIp(address: string): boolean {
  if (net.isIP(address) === 4) {
    const [a, b, c] = address.split(".").map(Number);
    return a === 10 ||
      (a === 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 0) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a >= 224);
  }
  if (net.isIP(address) === 6) {
    const normalized = address.toLowerCase();
    return normalized === "::1" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("fe8") ||
      normalized.startsWith("fe9") ||
      normalized.startsWith("fea") ||
      normalized.startsWith("feb") ||
      normalized.startsWith("::ffff:");
  }
  return true;
}

export async function assertPublicHttpUrl(input: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error("INVALID_URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("INVALID_PROTOCOL");
  if (url.username || url.password) throw new Error("CREDENTIAL_URL_NOT_ALLOWED");
  if (!url.hostname) throw new Error("INVALID_URL");
  if (net.isIP(url.hostname) && isPrivateIp(url.hostname)) throw new Error("PRIVATE_NETWORK_BLOCKED");

  const addresses = await dns.lookup(url.hostname, { all: true });
  if (addresses.length === 0) throw new Error("HOST_NOT_RESOLVED");
  if (addresses.some(({ address }) => isPrivateIp(address))) throw new Error("PRIVATE_NETWORK_BLOCKED");
  return url;
}
