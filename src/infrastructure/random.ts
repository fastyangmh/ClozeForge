export function practiceSeed() {
  const [seed] = crypto.getRandomValues(new Uint32Array(1));
  return seed ?? 0;
}
