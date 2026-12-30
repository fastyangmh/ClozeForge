// Called only after confirmation for this specific occurrence and destination.
export const references = {
  visit(url: URL) {
    window.open(url.href, "_blank", "noopener,noreferrer");
  },
  async requestImage(url: URL, signal: AbortSignal) {
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    if (!response.ok) throw new Error("Unavailable image");
    const mime =
      response.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    if (!/^image\/(png|jpeg|webp|gif|avif|bmp|apng)$/i.test(mime))
      throw new Error("Unsupported image");
    return response.blob();
  },
};
