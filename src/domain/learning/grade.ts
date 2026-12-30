export function grade(answer: string, submitted: string) {
  return answer.toLowerCase() === submitted.trim().toLowerCase();
}
