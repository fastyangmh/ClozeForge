import {
  RevisionRuleError,
  compareRevision,
  type RevisionInput,
} from "../domain/cloze/revision";
import type { RuleProgress, RuleResult } from "../domain/cloze/rules";
import { parseBackup } from "./backup-format";
import { restoreRecords } from "./backup-records";
import {
  type DrawHistory,
  analyzePractice,
  listCandidates,
  type PracticeSettings,
} from "../domain/cloze/practice";
import type { Document } from "../domain/document/document";

export type PracticeInput = DrawHistory & {
  document: Document;
  seed: number;
  settings: PracticeSettings;
};
export type AnalysisRequest =
  | { kind: "practice"; input: PracticeInput }
  | { kind: "candidates"; input: Omit<PracticeInput, "seed"> }
  | { kind: "revision"; input: RevisionInput }
  | { kind: "backup"; text: string | ArrayBuffer };

export function compute(job: AnalysisRequest, progress?: RuleProgress) {
  if (job.kind === "revision") {
    try {
      return {
        kind: "revision" as const,
        preview: compareRevision(job.input, progress),
      };
    } catch (error) {
      if (error instanceof RevisionRuleError)
        return { kind: "invalidRule" as const, index: error.index };
      throw error;
    }
  }
  if (job.kind === "backup")
    return {
      kind: "backup" as const,
      records: restoreRecords(
        parseBackup(
          typeof job.text === "string"
            ? job.text
            : new TextDecoder("utf-8", { fatal: true }).decode(job.text),
        ),
        progress,
      ),
    };
  if (job.kind === "candidates")
    return {
      kind: "candidates" as const,
      ...listCandidates(job.input.document, job.input.settings, progress),
    };
  const { input } = job;
  const { document, seed, settings } = input;
  return {
    kind: "practice" as const,
    ...analyzePractice(document, seed, settings, progress, input),
  };
}
export type AnalysisReply =
  | ReturnType<typeof compute>
  | { kind: "failed" }
  | { kind: "rule"; index: number | null; result?: RuleResult };
