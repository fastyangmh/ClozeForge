// Decimal kilobytes. Each section names ten different services and reuses
// technical terms so the draw can also pick words with many occurrences.
export function technicalNote(kb: number) {
  const sections = Array.from({ length: kb }, (_, section) => {
    let text = "## 區域 " + section + " — routing and replication\n\n";
    for (let row = 0; row < 5; row++) {
      const id = section * 10 + row * 2;
      text +=
        "**gateway-" +
        id +
        "** forwards HTTP/2 requests to replica-" +
        (id + 1) +
        " over the internal network. " +
        "快取更新後，檢查服務狀態。 Use `status --ready` to check the Redis connection.\n\n";
    }
    text += "~~~sh\ncachectl sync --replicas=5 --retry=3 --verify\n~~~\n\n";
    return text + "\n".repeat(1000 - Buffer.byteLength(text));
  });
  return Buffer.from(sections.join(""));
}
