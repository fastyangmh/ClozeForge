# ClozeForge

ClozeForge turns a learner’s Markdown notes into active recall practice. This vocabulary follows a note from the first blank through later review.

## Language

### Documents and questions

**Document** (文件)
A learner’s copy of a Markdown note, with a continuing identity across renames and revisions.
_Avoid_ file name, deck

**Document Version** (文件版本)
The content of a **Document** at one saved revision. An earlier **Practice Session** keeps the revision it began with.
_Avoid_ draft

**Cloze Type** (挖空類型)
The unit the learner is asked to recall. A Word can be a technical token, a Sentence is bounded by its text block, and Custom is a designated span.
_Avoid_ practice mode

**Cloze Candidate** (候選挖空內容)
A possible answer span identified in a **Document Version** before final question selection.
_Avoid_ question

**Canonical Content** (識別用內容)
The answer content used to recognize a continuing **Practice Item** across revisions. Two answers accepted by the same grading rule can still have different identities.

**Practice Item** (練習項目)
One knowledge target with its own learning history within a **Document**, distinguished by **Cloze Type** and **Canonical Content**. The same Word can occur many times yet count as one question.
_Avoid_ blank, card, occurrence

**Occurrence** (出現位置)
A specific place where a **Practice Item** appears in a **Document Version**. Only eligible occurrences are hidden together.
_Avoid_ question, line number

**Archived Item** (已封存項目)
A **Practice Item** whose content is absent from the current **Document Version** and whose history remains available for a future match.

**Ignored Item** (已忽略項目)
A **Practice Item** the learner explicitly excludes from future selection while keeping its history.

**Practice Mode** (練習模式)
The strategy for selecting questions. Random favors coverage, Weakness targets recent difficulties, Custom uses learner-defined rules and Scheduled (planned for P2) targets due items.
_Avoid_ cloze type

**Practice Preset** (練習設定檔)
A named, reusable collection of exercise settings that a learner can apply across **Documents**, planned for P1.

### A practice session

**Practice Session** (練習工作階段)
One exercise with a fixed **Document Version**, selection, order and settings, including any retries. Resuming continues that exercise, while starting again creates a new one.
_Avoid_ login session, retry round

**Session Item** (本次練習項目)
One selected **Practice Item** in one **Practice Session**, with its eligible **Occurrences**, attempts, hints and result.
_Avoid_ individual blank

**Attempt** (作答嘗試)
A submitted answer for a **Session Item**, including a correct answer accepted automatically. An unfinished draft is still in progress.
_Avoid_ keystroke

**Hint Event** (提示事件)
One use of a progressive clue that leaves something for the learner to recall.

**Reveal** (公布答案)
The learner’s deliberate request to see the complete answer. It remains part of the history after a self-assessment.
_Avoid_ final hint

**Practice Outcome** (練習結果)
The classification of the learner’s result on a **Session Item**. The first pass has one primary outcome, and each retry has its own result.

| Outcome | 繁體中文 | Meaning |
|---|---|---|
| Recalled | 獨立回憶 | Correct without hints or reveal, even after corrections |
| Assisted | 輔助回憶 | Correct after one or more hints without a reveal |
| Forgotten | 遺忘 | Revealed without a positive self-assessment |
| Self-assessed correct | 自評正確 | Learner confirms correctness after reveal, with or without a submission |
| Unanswered | 未作答 | No resolved answer at the end of the first pass |

**Retry Round** (重試回合)
Another opportunity within the original **Practice Session** to recall **Session Items** whose primary **Practice Outcome** was Forgotten. Success measures recovery while preserving the primary result.

**Settlement** (練習結算)
The point at which a completed **Practice Session** contributes its answered primary results to long-term learning history exactly once. A paused or discarded exercise contributes nothing.

### Learning and review

**Forgetting Count** (累積遺忘次數)
The number of settled **Practice Sessions** in which a **Practice Item** had a primary Forgotten result. Repeated appearances, wrong submissions and retries cannot increase that count within one session.
_Avoid_ incorrect attempts, reveal count

**Independent Recall Rate** (獨立回憶率)
The share of answered primary items classified as Recalled. Unanswered items affect completion only.

**First-attempt Accuracy** (首次答對率)
The share of answered primary items recalled independently on the first **Attempt**.

**Weakness Level** (弱點等級)
A short-term review priority of High, Medium, Low or New, based on up to five recent answered, settled primary results.
_Avoid_ mastery

**Memory State** (記憶狀態)
A longer-term assessment of knowledge planned for P1, with five states (New, Learning, Struggling, Familiar and Mastered). It is separate from **Weakness Level**.

**Review Strategy** (複習策略)
The way prior practice guides which **Practice Items** a learner sees next.

**Weakness Review** (弱點複習)
A new **Practice Session** prioritizing high and medium **Weakness Levels**, optionally mixed with other eligible material.
_Avoid_ retry round
