import { parseBackup } from "./backup-format";
import { restoreRecords } from "./backup-records";
import { startPractice, type PracticeSettings } from "../domain/cloze/practice";
import type { Document } from "../domain/document/document";

export type PracticeInput = {
  document: Document;
  seed: number;
  settings: PracticeSettings;
};
export type AnalysisRequest =
  { kind: "practice"; input: PracticeInput } | { kind: "backup"; text: string };

export function compute(job: AnalysisRequest) {
  if (job.kind === "backup")
    return {
      kind: "backup" as const,
      records: restoreRecords(parseBackup(job.text)),
    };
  const { input } = job;
  const { document, seed, settings } = input;
  return {
    kind: "practice" as const,
    plan: startPractice(document, seed, settings),
  };
}
export type AnalysisReply = ReturnType<typeof compute> | { kind: "failed" };
