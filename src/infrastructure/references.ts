import {
  supportedImage,
  webDestination,
  type WebDestination,
} from "../domain/document/destinations";
function verified(url: WebDestination) {
  const checked = webDestination(url.href);
  return checked && checked.host === url.host && checked.href === url.href;
}
// Called only after confirmation for this specific occurrence and destination.
export const references = {
  visit(url: WebDestination) {
    if (verified(url)) window.open(url.href, "_blank", "noopener,noreferrer");
  },
  async requestImage(url: WebDestination, signal: AbortSignal) {
    if (!verified(url)) throw new Error("Invalid image address");
    const response = await fetch(url.href, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    if (!response.ok) throw new Error("Unavailable image");
    const mime =
      response.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    if (!supportedImage(mime)) throw new Error("Unsupported image");
    return response.blob();
  },
};
