export function downloadJson(data: string, name: string) {
  download(data, name, "application/json");
}
export function downloadMarkdown(source: string, name: string) {
  const safe = Array.from(name.trim(), (c) =>
    c.charCodeAt(0) < 32 || '/\\:*?"<>|'.includes(c) ? "_" : c,
  )
    .join("")
    .replace(/\.md$/i, "")
    .slice(0, 100);
  download(source, (safe || "note") + ".md", "text/markdown;charset=utf-8");
}

function download(data: string, name: string, type: string) {
  const link = document.createElement("a");
  link.download = name;
  const url = URL.createObjectURL(new Blob([data], { type }));
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readJsonFile(file: File, signal: AbortSignal) {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    signal.throwIfAborted();
    const reader = new FileReader();
    const cancel = () => {
      reader.abort();
      reject(signal.reason);
    };
    signal.addEventListener("abort", cancel, { once: true });
    reader.onloadend = () => signal.removeEventListener("abort", cancel);
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(file);
  });
}
