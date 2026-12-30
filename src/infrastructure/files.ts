export function downloadJson(data: string, name: string) {
  const link = document.createElement("a");
  link.download = name;
  const url = URL.createObjectURL(
    new Blob([data], { type: "application/json" }),
  );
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
