import "server-only";
import { MAX_UPLOAD_BYTES } from "./photos";
import { outboundDispatcher, urlProblem } from "./webhooks";

const TIMEOUT_MS = 15_000;
const MAX_MB = MAX_UPLOAD_BYTES / 1024 / 1024;

/** Download a photo from a link someone gave us. On a shared server, only public https addresses. Errors are fit to show. */
export async function downloadImage(url: string): Promise<Uint8Array<ArrayBuffer>> {
  // An IP address skips the dispatcher's DNS check, so check the URL itself too.
  const problem = urlProblem(url);
  if (problem) throw new Error(`Can't use that link: ${problem}.`);
  const failed = () => new Error("Could not download the photo. The link must open the image itself, without a sign-in or redirect.");
  let res: Response;
  try {
    res = await fetch(url, {
      // A redirect could lead to a private address.
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: "image/*" },
      // @ts-expect-error undici's dispatcher option isn't in the DOM fetch types.
      dispatcher: outboundDispatcher(),
    });
  } catch {
    throw failed();
  }
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => {});
    throw failed();
  }
  // Counted as it arrives: the declared length can be missing or wrong.
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { value, done } = await reader.read().catch(() => {
      throw failed();
    });
    if (done) break;
    size += value.byteLength;
    if (size > MAX_UPLOAD_BYTES) {
      await reader.cancel().catch(() => {});
      throw new Error(`That photo is too large (${MAX_MB} MB at most).`);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return bytes;
}
