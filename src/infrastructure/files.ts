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

export function readJsonFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      try {
        resolve(
          new TextDecoder("utf-8", { fatal: true }).decode(
            reader.result as ArrayBuffer,
          ),
        );
      } catch (error) {
        reject(error);
      }
    };
    reader.readAsArrayBuffer(file);
  });
}
