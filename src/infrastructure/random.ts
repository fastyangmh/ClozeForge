export function practiceSeed() {
  const [seed] = crypto.getRandomValues(new Uint32Array(1));
  return seed ?? 0;
}

export function newId() {
  return crypto.getRandomValues(new Uint32Array(4)).join("-");
}
