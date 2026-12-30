import type { DrawSettings } from "../domain/cloze/practice";
import { defaultAmount, type Amount } from "../domain/cloze/amount";
import type { RegexRule } from "../domain/cloze/rules";
import {
  selectionSettings,
  type ClozeSelection,
  type MixedTypes,
  type PracticeMode,
} from "../domain/cloze/selection";
import { defaultGrading, type Grading } from "../domain/learning/grade";
import { defaultStopWords, type StopWords } from "../domain/cloze/words";
import { useEffect, useSyncExternalStore } from "react";
import {
  defaultEligibility,
  type Eligibility,
} from "../domain/document/eligibility";
import { create } from "zustand";

type HintInfo = { count: number; level: number; length: number };
type Language = "system" | "en" | "zh-TW";
type Theme = "system" | "dark" | "light";

export const usePreferences = create<{
  mode: PracticeMode;
  setMode: (mode: PracticeMode) => void;
  amount: Amount;
  setAmount: (amount: Amount) => void;
  rules: readonly RegexRule[];
  setRules: (rules: readonly RegexRule[]) => void;
  clozeType: ClozeSelection;
  parseMarks: boolean;
  setParseMarks: (value: boolean) => void;
  mixedTypes: MixedTypes;
  setMixedTypes: (value: MixedTypes) => void;
  setClozeType: (value: ClozeSelection) => void;
  grading: Grading;
  setGrading: (next: Grading) => void;
  stopWords: StopWords;
  setStopWords: (filter: StopWords) => void;
  eligibility: Eligibility;
  setEligibility: (eligibility: Eligibility) => void;
  language: Language;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  setLanguage: (language: Language) => void;
}>((set) => ({
  setMode: (mode) => set({ mode }),
  amount: defaultAmount,
  setAmount: (amount) => set({ amount }),
  rules: [],
  setRules: (rules) => set({ rules }),
  ...selectionSettings({}),
  setParseMarks: (parseMarks) => set({ parseMarks }),
  setMixedTypes: (mixedTypes) => set({ mixedTypes }),
  setClozeType: (clozeType) => set({ clozeType }),
  grading: defaultGrading,
  setGrading: (grading) => set({ grading }),
  stopWords: defaultStopWords,
  setStopWords: (stopWords) => set({ stopWords }),
  eligibility: defaultEligibility,
  setEligibility: (eligibility) => set({ eligibility }),
  language: "system",
  theme: "system",
  setTheme: (theme) => set({ theme }),
  setLanguage: (language) => set({ language }),
}));

// Send only generation settings to the worker, leaving UI actions and saved
// trees behind. Older sessions may predate configurable amounts and rules.
export function drawValues(settings: DrawSettings) {
  const {
    amount = defaultAmount,
    rules = [],
    grading,
    stopWords,
    eligibility,
  } = settings;
  return {
    ...selectionSettings(settings),
    amount,
    rules,
    grading,
    stopWords,
    eligibility,
  };
}
export function preferenceValues(
  state: ReturnType<typeof usePreferences.getState>,
) {
  return { ...drawValues(state), language: state.language, theme: state.theme };
}
export type SavedPreferences = ReturnType<typeof preferenceValues>;

const messages = {
  en: {
    language: "Language",
    theme: "Theme",
    light: "Light",
    dark: "Dark",
    system: "System",
    library: "Library",
    document: "Document",
    practice: "Practice",
    report: "Practice Report",
    settings: "Settings",
    offline: {
      install: "Install ClozeForge",
      reload: "Reload this page normally to enable offline use.",
      installFailed: "Installation failed. Try again from the browser menu.",
      instructions:
        "To install, use your browser’s Install or Add to Home Screen option if available. Reopen this address in the same browser and profile to access your library.",
      update: "Update available. Back up your library below before updating.",
      pause: "Pause or finish practice before updating.",
      apply: "Apply update",
      confirm: "Install this update and reload ClozeForge?",
      failed: "Could not update. Check your connection and try again.",
      tabs: "Close other ClozeForge tabs and try again.",
      save: "Save your changes and resolve any import or storage errors before updating.",
      ready: "Ready offline",
      preparing: "Preparing for offline use…",
      unavailable:
        "Online only. Offline use requires HTTPS or localhost, a production build and browser storage access.",
    },
    localData: {
      title: "Local storage",
      origin: "Notes and progress stay in this browser profile at",
      separate:
        ". Changing the address, port, browser or profile opens a separate library. Clearing site data removes your records.",
      usage: "Estimated site usage",
      low: "Space is low. Download a backup before freeing storage.",
      persistence: "Storage protection",
      protected: "Persistent",
      temporary: "Best effort",
      denied:
        "Persistence was not granted. You can keep practicing. Keep a backup outside this browser.",
      unavailable: "Unavailable",
      request: "Request persistent storage",
      description:
        "Persistent storage helps prevent automatic removal when the device runs low on space.",
      last: "Last confirmed backup",
      never: "Never",
      dismiss: "File not saved",
      saved: "I saved the file",
      verify:
        "Check your downloads. Confirm only after the JSON file has been saved.",
      schedule: "Remind me every 30 days",
      due: "Time to back up your library",
      beforeUpdate: "Back up before updating",
      upgrade:
        "Save a copy before a major upgrade or a move to another address.",
      failed: "Could not save the reminder or backup date. Try again.",
      rescue: "Export unsaved changes",
      rescueWarning:
        "Download your settings and any unsaved paste, import or rename in plaintext? Keep this rescue file private. A full library restore requires a separate backup.",
      notSaved: "Changes may be unsaved.",
      erase: "Erase all local data",
      caution:
        "Erasing this library permanently removes every note, version, draft, setting and practice record, including trash. Download a backup first.",
      confirm:
        "Erase all local data and unsaved changes in this browser profile at this address? This cannot be undone.",
      error:
        "Data was not erased. Check for unsaved changes or activity in another tab and try again.",
    },
    backup: "Backup and restore",
    plaintext:
      "Your JSON backup contains notes, settings, drafts and practice history in plaintext. Keep the file private.",
    confirmExport:
      "Download a plaintext copy of all your notes, drafts, settings and practice history?",
    confirmReplace:
      "Replace this entire library, including unsaved text, settings and practice history? This cannot be undone.",
    backupFile: "JSON backup",
    downloadBackup: "Download backup",
    downloadCurrent: "Download current backup",
    chooseBackup: "Choose backup",
    restorePreview: "Restore preview",
    backupDetails: {
      trashed: "In trash",
      archived: "Archived items",
      ignored: "Ignored items",
      editorDrafts: "Editor drafts",
      pasted: "Unsaved pastes",
    },
    backupFormat: "Backup format",
    dataType: "Data",
    current: "Current",
    incoming: "Backup",
    backupCounts: {
      documents: "Documents",
      versions: "Versions",
      sessions: "Completed",
      unfinished: "Unfinished",
    },
    replacement:
      "Restoring replaces all local data, including settings and drafts. Download your current backup first if you want to keep it.",
    replaceLibrary: "Replace library",
    invalidBackup:
      "Cannot open this backup. Choose a complete, supported ClozeForge JSON file.",
    restoreFailed:
      "The library was not replaced. Check local changes and storage, then preview the file again.",
    exportFailed:
      "Could not export the library. Check local storage and retry any failed saves.",
    restored: "Backup restored.",
    toggle: "Toggle navigation",
    navigation: "Navigation",
    markdown: "Markdown note",
    recents: "Recently opened",
    search: "Search by name",
    sort: "Sort documents",
    byName: "Name",
    favorites: "Favorites",
    favorite: "Favorite",
    unfavorite: "Unfavorite",
    rename: "Rename",
    documentName: "Document name",
    saveName: "Save name",
    trash: "Trash",
    moveToTrash: "Move to trash",
    emptyTrash: "Empty trash",
    restoreDocument: "Restore",
    deleteForever: "Delete permanently",
    editorDrafts: "Editor drafts",
    trashHelp:
      "Restore these documents at any time. Nothing expires automatically.",
    purgeWarning:
      "Permanently delete the listed documents and their settings, drafts and practice history? This cannot be undone.",
    unavailable:
      "This document is unavailable. Check the trash in your Library.",
    cancel: "Cancel",
    openSaved: "Open",
    noMatches: "No matching documents.",
    bothMatches:
      "This name and content each match a different document. Create a separate copy?",
    sameName:
      "A different note already has this name. Keep both as separate documents?",
    sameSource:
      "This content is already saved with another name. Create a separate copy?",
    importAs: "Import as",
    newCopy: "New copy",
    updateDocument: "Update document",
    createCopy: "Create copy",
    updateSuggestion:
      "A document has this name with different contents. Update it or choose a new copy.",
    duplicateWarning: "The same content is saved under another name.",
    updateWarning:
      "The selected document will use the incoming name and content. Save pending edits there first.",
    sameContent: "Same content",
    previewChanges: "Preview changes",
    revisionPreview: "Revision preview",
    changes: {
      retained: "Retained",
      added: "Added",
      removed: "Removed",
      uncertain: "Uncertain",
    },
    changeHelp:
      "Exact matches keep their history, including returning items. Removed items are archived. Similar spellings marked uncertain start fresh.",
    previewOnly: "Disabling a rule here only affects this preview.",
    omittedRules: "Disabled for this preview",
    revisionError:
      "Could not preview changes. Check document rules or reload after exporting your draft.",
    archived: "Archived",
    editMarkdown: "Edit Markdown",
    exportMarkdown: "Export Markdown",
    exportDraft: "Export draft",
    documentSource: "Document source",
    saveChanges: "Save changes",
    revision: "Revision",
    draftSaved: "Draft saved locally",
    savingDocument: "Saving document…",
    pendingDraft: "Draft pending",
    draftHelp:
      "Practice and Markdown export use the saved revision until you save changes.",
    markdownWarning:
      "This download contains your note in plaintext. Keep it private. Continue?",
    editFailed:
      "Could not save. Check available space or changes in another tab. Export your draft before reloading.",
    saveNote: "Save note",
    savedNote: "Saved",
    unsaved: "Save or start practice to keep this note.",
    savedPreferences: "Settings saved",
    storageError:
      "Could not access local data. Check browser storage and try again.",
    retryStorage: "Try again",

    file: "Markdown file",
    importFile: "Import .md",
    open: "Open document",
    fileError: "Choose a UTF-8 or BOM-marked UTF-16 Markdown (.md) file.",
    replace: "Replace the current note with this file?",
    privacy: "Your notes stay on this device.",
    empty: "Open a note in the Library first.",
    start: "Start practice",
    practiceMode: "Practice mode",
    randomMode: "Random",
    customMode: "Custom",
    randomHelp:
      "Favor unseen and less recently selected items. Enabled rules still apply.",
    customHelp:
      "Use your rules and cloze types without prioritizing practice history.",
    globalDraw: "Defaults for new notes",
    localDraw: "Settings for this note",
    applyDefaults: "Use defaults",
    previewCount: "Preview count",
    drawPreview: "Draw preview",
    zeroInclude: "Include rules removed every candidate.",
    zeroExclude: "Exclude rules removed every candidate.",
    zeroBase:
      "No candidates were found before filtering. Check the cloze type, Markdown selection and word filters.",
    editSettings: "Edit settings",
    resetDraw: "Reset draw",
    resetHelp:
      "Reset restores Word at 20% and disables rules. Your patterns are kept.",
    returnNote: "Return to note",
    candidates: (n: number) => (n === 1 ? "1 candidate" : n + " candidates"),
    selectedCount: (n: number) => n + " selected",
    aboveTarget: "All eligible marks are kept even above the target.",
    withinBudget: (target: number) =>
      "The configured amount targets " +
      target +
      (target === 1 ? " item." : " items."),
    editCopy: "Edit a copy",
    newNote: "New note",
    analyzing: "Analyzing document…",
    cancelAnalysis: "Cancel analysis",
    analysisFailed: "Could not analyze this document.",
    retryAnalysis: "Retry analysis",
    amount: "Question amount",
    percent: "Percentage",
    amountCount: "Item count",
    itemsUnit: "items",
    fixed: "Fixed count",
    everyItem: "All",
    invalidPercent: "Enter a whole number from 1 to 100.",
    invalidCount: "Enter a positive whole number.",
    allHelp:
      "Hide every eligible item, even in short sentences. Exclusions still apply.",
    shortfall: (actual: number, target: number) =>
      actual + " of " + target + " items.",
    context:
      "Fewer words were hidden to keep the surrounding context readable.",
    available: "There are fewer eligible items than requested.",
    overlap: "Overlapping blanks were removed.",
    clozeType: "Cloze type",
    word: "Word",
    sentence: "Sentence",
    ruleStages: (before: number, included: number, retained: number) =>
      before +
      (before === 1 ? " candidate" : " candidates") +
      " · " +
      included +
      " after Include · " +
      retained +
      " after Exclude",
    ruleFailed: (n: number) =>
      "Rule " + n + " failed. Edit or disable it, or retry.",
    regexRules: "Regex rules",
    rule: "Rule",
    enableRule: "Enable rule",
    removeRule: "Remove rule",
    disableRule: "Disable rule",
    editRule: "Edit rule",
    enabled: "Enabled",
    disabled: "Disabled",
    ruleType: "Rule type",
    include: "Include",
    exclude: "Exclude",
    extract: "Extract",
    pattern: "Pattern",
    flags: "Flags",
    addRule: "Add rule",
    testRules: "Test rules",
    regexHelp:
      "Enter JavaScript patterns without slashes. Extract adds full matches as Custom candidates. Empty matches are skipped. Any Include can qualify an item. With no Includes, all qualify. Excludes always win.",
    ruleTimeout: (n: number) =>
      "Rule " + n + " timed out. Edit or disable it, or retry.",
    badRule: (n: number) => "Check rule " + n + " before continuing.",
    invalidPattern: "Invalid pattern or flags.",
    spansMatched: (n: number) =>
      n === 1 ? "1 matching span" : n + " matching spans",
    itemsMatched: (n: number) =>
      n === 1 ? "1 matching item" : n + " matching items",
    noRuleMatches:
      "No eligible items. Check rule counts and Markdown selection.",
    custom: "Custom only",
    mixed: "Mixed",
    automatic: "Automatic questions",
    both: "Word and Sentence",
    recognizeMarks: "Recognize {{answer}} marks",
    allMarks: "Practice every eligible mark outside code.",
    reserveMarks:
      "Keep all eligible marks, even above the target. Fill remaining slots automatically.",
    literalMarks: "Treat braces as literal text in templates.",
    disabledMarks: "Enable marks or choose another cloze type.",
    noMarks:
      "No eligible marks. Check your selection and add {{answer}} outside code.",
    noMixed:
      "No eligible items. Check the selected types and Markdown selection.",

    wordKeys: "Enter checks your answer.",
    sentenceKeys: "Enter adds a line. Ctrl or ⌘ + Enter checks your answer.",
    noSentences:
      "No eligible sentences. Check your Markdown selection or add more text.",
    noWords:
      "No eligible words. Check your selection and Word filters, or add more text.",
    matching: "Answer matching",
    strict: "Strict matching",
    exact: "Match the original answer exactly.",
    normalized: "Normalized matching",
    ignoreCase: "Ignore case",
    trim: "Trim leading and trailing spaces",
    collapseWhitespace: "Collapse whitespace",
    foldWidth: "Accept full-width letters and digits",
    terminalPunctuation: "Allow optional sentence endings (. ? ! 。？！)",
    filters: "Word filters",
    english: "Skip common English words",
    chinese: "Skip common Chinese words",
    selection: "Markdown selection",
    blocks: "Blocks",
    inline: "Inline text",
    paragraph: "Paragraphs",
    list: "Lists",
    quote: "Quotes",
    cell: "Table cells",
    heading: "Headings",
    code: "Code blocks",
    plain: "Plain text",
    emphasis: "Bold and italic",
    inlineCode: "Inline code",
    link: "Link labels",
    deleted: "Strikethrough",
    reference: {
      image: "Image",
      blocked: "Unavailable image",
      loading: "Loading image…",
      failed:
        "Could not load image. Check your connection or the site’s sharing permissions, then try again.",
      offline: "You are offline. Reconnect to load this image.",
      load: "Load image",
      open: "Open link",
      contact:
        "Request this image from the site below? The site will see your request, including the image address and your IP address.",
      visit:
        "Open this address in a new tab? The destination will receive the URL and see your IP address.",
    },
    task: "Task status",
    reveal: "Reveal answer",
    revealKey: "Reveal answer (Alt+R)",
    forgotten: "Forgotten",
    selfAssessed: "Self-assessed correct",
    markCorrect: "Mark my answer correct",
    hint: "Hint",
    hintKey: "Hint (Alt+H)",
    hintInfo: ({ count, level, length }: HintInfo) =>
      length +
      (length === 1 ? " character" : " characters") +
      " · Hints " +
      count +
      " · Level " +
      level,
    assistedLabel: "Assisted recall",
    assisted: "Correct! Assisted recall.",
    answer: "Answer",
    replay: "Replay selection",
    redraw: "Fresh draw",
    itemCount: (n: number) => (n === 1 ? "1 item" : n + " items"),
    positionCount: (n: number) => (n === 1 ? "1 position" : n + " positions"),
    previous: "Previous item",
    next: "Next item",
    errors: "Incorrect checks",
    pause: "Pause",
    paused: "Practice paused",
    unfinished: "Unfinished practice",
    documentHistory: "Document history",
    history: "Practice history",
    noHistory: "No completed practice yet.",
    answered: "Answered",
    saving: "Saving results…",
    statistics: "Document statistics",
    ignoreItem: "Ignore",
    undoIgnore: "Undo ignore",
    ignoredItem: "Ignored",
    ignoredItems: "Ignored items",
    noIgnored: "No ignored items",
    ignoreEffect:
      "Ignoring an item skips this answer and Cloze Type in future draws for this document. Saved selections and history stay intact.",
    weaknessLevels: "Weakness levels",
    weaknessBasis:
      "Up to five answered first passes, oldest to newest. Retries do not affect priority.",
    weaknessRank:
      "Within a level, higher forgetting and hint rates come first, then the longest time since practice.",
    includeNew: "Include new items",
    removeNew: "Show history only",
    levels: { high: "High", medium: "Medium", low: "Low", new: "New" },
    reasons: {
      latestForgotten: "Latest answer was Forgotten.",
      frequentForgetting:
        "Forgotten at least three times in the last five answers.",
      recentForgetting: "Forgotten during the recent window.",
      frequentAssistance: "At least two assisted answers.",
      infrequentHelp:
        "No forgotten answers and fewer than two assisted answers.",
      noEvidence: "No answered first pass yet.",
    },
    recalledLabel: "Recalled",
    customType: "Custom",
    lifetimeRecall: "Lifetime independent recall",
    recentRecall: "Recent independent recall",
    recentForgotten: "Recent forgetting",
    recentHints: "Recent hint usage",
    lastPractice: "Last practiced",
    moreItems: "Show more items",
    exportProgress: "Export progress",
    reload: "Reload",
    revisionConflict:
      "This document changed in another tab. Export any local edits before reloading.",
    invalidated: {
      upgrade: "Another tab requested a database upgrade. Reload to continue.",
      deleted: "Local data was deleted in another tab. Reload to start again.",
      replaced:
        "The library was replaced in another tab. Reload to open the new library.",
    },
    takeOver: "Take over",
    otherWriter: "Another tab is editing this practice session.",
    confirmTakeOver:
      "Continue here with the latest saved progress? The other tab will stop editing.",
    progressFailed:
      "Practice progress could not be saved. Retry or export before leaving.",
    recoveryWarning:
      "This plaintext recovery file contains your note and learning data, including unfinished drafts. Keep it private. Export now?",
    resume: "Resume",
    discard: "Discard",
    confirmDiscard:
      "Discard this session? All progress will be lost. Your current Library note will not change.",
    finish: "Finish practice",
    retryRound: "Retry round",
    finishRound: "Finish round",
    confirmDiscardRound:
      "Discard this retry round? Your earlier results will stay in the report.",
    firstForgotten: "First-pass forgotten",
    recovered: "Recovered",
    remaining: "Still forgotten",
    retryForgotten: "Forgotten on retry",
    retryRounds: "Retry rounds",
    retryRule:
      "Correct answers, including assisted and self-assessed answers, count as recovery. First-pass results stay the same.",
    retryFirst: "Retry forgotten items",
    retryAgain: "Retry remaining items",
    continueRetry: "Continue retry round",
    done: "Done",
    completed: "Practice completed",
    completion: "Completion",
    duration: "Duration",
    unanswered: "Unanswered",
    rates: {
      recalled: "Independent recall",
      assisted: "Assisted recall",
      forgotten: "Forgotten",
      selfAssessed: "Self-assessed correct",
      firstAttempt: "First-attempt accuracy",
      hintUse: "Hint usage",
    },
    rateBase:
      "These rates use answered items only. A dash means there are no answers to measure.",
    noWeakItems:
      "No eligible High or Medium items. Try Random with the same filters.",
    startRandom: "Start Random practice",
    weakOnly: "Weak items only",
    onlyHelp:
      "Practice High and Medium items from this document in a new session. The session may be shorter if fewer qualify.",
    reviewTitle: "Weakness Review",
    startReview: "Start Weakness Review",
    reviewHelp:
      "Start a new session with this document’s settings. Aim for 70% High then Medium items and 30% other material. Other items fill any gaps.",
    reviewMix: (weak: number, other: number) =>
      "Weakness Review · " + weak + " weak · " + other + " other",
    weakAnswers: "Answers to review",
    noWeak: "No assisted or forgotten answers.",
    forgettingCount: "Forgetting count",
    progress: "Progress",
    check: "Check answer",
    correct: "Correct!",
    retry: "Incorrect. Try again.",
    emptyPractice: "No active practice session.",
    emptyReport: "Finish a practice session to see your report.",
    characters: "characters",
    placeholder: "Paste your Markdown here…",
    intro: "Turn Markdown notes into active recall practice.",
  },
  "zh-TW": {
    language: "介面語言",
    theme: "主題",
    light: "淺色",
    dark: "深色",
    system: "跟隨系統",
    library: "文件庫",
    document: "文件",
    practice: "練習",
    report: "練習報告",
    settings: "設定",
    offline: {
      install: "安裝 ClozeForge",
      reload: "請以一般方式重新載入頁面，啟用離線功能。",
      installFailed: "安裝失敗。請從瀏覽器選單重試。",
      instructions:
        "若瀏覽器支援，可選擇「安裝」或「加入主畫面」。請以相同瀏覽器和使用者設定檔重開此網址，存取原有文件庫。",
      update: "有新版本。建議先在下方備份文件庫，再套用更新。",
      pause: "請先暫停或結束練習再更新。",
      apply: "套用更新",
      confirm: "安裝更新並重新載入 ClozeForge？",
      failed: "更新失敗。請檢查連線後重試。",
      tabs: "請關閉其他 ClozeForge 分頁後重試。",
      save: "請先儲存變更，並處理尚未完成的匯入或儲存錯誤。",
      ready: "可離線使用",
      preparing: "正在準備離線資源…",
      unavailable:
        "目前僅能連線使用。離線功能需要 HTTPS 或 localhost、正式建置版本及瀏覽器儲存權限。",
    },
    localData: {
      title: "本機儲存空間",
      origin: "筆記與練習進度保存在這個瀏覽器設定檔，對應的網址為",
      separate:
        "。更換網址、連接埠、瀏覽器或設定檔會開啟另一個文件庫。清除網站資料也會刪除本機紀錄。",
      usage: "網站用量估計",
      low: "儲存空間即將用盡。建議先下載備份，再釋出空間。",
      persistence: "儲存保護",
      protected: "已啟用持久儲存",
      temporary: "一般儲存",
      denied: "瀏覽器未核准持久儲存。仍可繼續練習，請在瀏覽器外保留備份。",
      unavailable: "無法取得",
      request: "要求持久儲存",
      description: "持久儲存可降低裝置空間不足時，瀏覽器自動移除資料的風險。",
      last: "上次確認的備份",
      never: "尚無",
      dismiss: "未儲存檔案",
      saved: "已儲存備份",
      verify: "請檢查下載位置，確認 JSON 檔案已儲存後再按下確認。",
      schedule: "每 30 天提醒我備份",
      due: "該備份文件庫了",
      beforeUpdate: "更新前先備份",
      upgrade: "進行重大升級或移至其他網址前，請先下載備份。",
      failed: "無法儲存提醒設定或備份日期，請再試一次。",
      rescue: "匯出未儲存的變更",
      rescueWarning:
        "確定以明文下載設定及未儲存的貼文、匯入內容或新名稱嗎？請妥善保管救援檔。還原整個文件庫需要完整備份。",
      notSaved: "變更可能尚未儲存。",
      erase: "清除全部本機資料",
      caution:
        "清除文件庫會永久刪除所有筆記、版本、草稿、設定及練習紀錄，包含垃圾桶內的資料。請先下載備份。",
      confirm:
        "確定清除此瀏覽器設定檔在這個網址的全部本機資料及未儲存的變更嗎？此操作無法復原。",
      error: "尚未清除資料。請檢查未儲存的變更或其他分頁的操作後，再試一次。",
    },
    backup: "備份與還原",
    plaintext:
      "JSON 備份以明文保存筆記、設定、草稿及練習歷程。請妥善保管檔案。",
    confirmExport: "確定下載所有筆記、草稿、設定及練習歷程的明文備份嗎？",
    confirmReplace:
      "確定取代整個文件庫，包含尚未儲存的文字、設定與練習歷程嗎？此操作無法復原。",
    backupFile: "JSON 備份",
    downloadBackup: "下載備份",
    downloadCurrent: "下載目前的備份",
    chooseBackup: "選擇備份檔",
    restorePreview: "還原預覽",
    backupDetails: {
      trashed: "垃圾桶內的文件",
      archived: "已封存項目",
      ignored: "已忽略項目",
      editorDrafts: "編輯草稿",
      pasted: "未儲存的筆記",
    },
    backupFormat: "備份格式",
    dataType: "資料",
    current: "目前",
    incoming: "備份",
    backupCounts: {
      documents: "文件",
      versions: "文件版本",
      sessions: "已完成練習",
      unfinished: "未完成練習",
    },
    replacement:
      "還原會取代所有本機資料，包括設定和草稿。若要保留目前資料，請先下載備份。",
    replaceLibrary: "取代文件庫",
    invalidBackup:
      "無法開啟備份。請選擇完整且版本受支援的 ClozeForge JSON 檔案。",
    restoreFailed: "未取代文件庫。請檢查本機變更與儲存空間，再重新預覽檔案。",
    exportFailed: "無法匯出文件庫。請檢查儲存空間，並重試失敗的儲存操作。",
    restored: "已還原備份。",
    toggle: "切換導覽列",
    navigation: "導覽",
    markdown: "Markdown 筆記",
    recents: "最近開啟",
    search: "搜尋文件名稱",
    sort: "排序文件",
    byName: "名稱",
    favorites: "收藏",
    favorite: "收藏",
    unfavorite: "取消收藏",
    rename: "重新命名",
    documentName: "文件名稱",
    saveName: "儲存名稱",
    trash: "垃圾桶",
    moveToTrash: "移至垃圾桶",
    emptyTrash: "清空垃圾桶",
    restoreDocument: "復原",
    deleteForever: "永久刪除",
    editorDrafts: "編輯草稿",
    trashHelp: "可以隨時復原，垃圾桶不會自動清空。",
    purgeWarning:
      "確定永久刪除這些文件及其設定、草稿和練習歷程嗎？此操作無法復原。",
    unavailable: "無法開啟這份文件，請至文件庫查看垃圾桶。",
    cancel: "取消",
    openSaved: "開啟",
    noMatches: "找不到符合的文件。",
    bothMatches: "檔名和內容分別符合兩份不同的文件。要另存一份嗎？",
    sameName: "已有同名文件，內容不同。要另存為獨立文件並保留兩份嗎？",
    sameSource: "相同內容已用其他名稱儲存。要另存為獨立文件嗎？",
    importAs: "匯入方式",
    newCopy: "新增副本",
    updateDocument: "更新文件",
    createCopy: "建立副本",
    updateSuggestion: "已有同名文件，內容不同。可更新該文件或選擇新增副本。",
    duplicateWarning: "已有其他名稱的文件使用相同內容。",
    updateWarning: "所選文件將改用匯入的檔名與內容。請先儲存該文件的編輯草稿。",
    sameContent: "相同內容",
    previewChanges: "預覽變更",
    revisionPreview: "版本變更預覽",
    changes: {
      retained: "保留",
      added: "新增",
      removed: "移除",
      uncertain: "不確定",
    },
    changeHelp:
      "完全相符的項目會保留歷程，包含重新出現的項目。移除的項目會封存。拼寫相近且標為不確定的項目將重新累積歷程。",
    previewOnly: "停用規則只會影響這次預覽。",
    omittedRules: "本次預覽已停用的規則",
    revisionError: "無法預覽變更。請檢查文件規則，或先匯出草稿再重新載入。",
    archived: "已封存",
    editMarkdown: "編輯 Markdown",
    exportMarkdown: "匯出 Markdown",
    exportDraft: "匯出草稿",
    documentSource: "文件原文",
    saveChanges: "儲存變更",
    revision: "版本",
    draftSaved: "草稿已儲存於本機",
    savingDocument: "正在儲存文件…",
    pendingDraft: "草稿待儲存",
    draftHelp: "儲存變更前，練習與 Markdown 匯出都會使用上次儲存的版本。",
    markdownWarning: "下載檔案將包含明文筆記，請妥善保管。確定要繼續嗎？",
    editFailed:
      "儲存失敗。請檢查可用空間或其他分頁的變更，重新載入前請先匯出草稿。",
    saveNote: "儲存筆記",
    savedNote: "已儲存",
    unsaved: "儲存或開始練習即可保留這份筆記。",
    savedPreferences: "已儲存設定",
    storageError: "無法存取本機資料，請檢查瀏覽器儲存空間後再試。",
    retryStorage: "再試一次",

    file: "Markdown 檔案",
    importFile: "匯入 .md",
    open: "開啟文件",
    fileError: "請選擇 UTF-8 或含 BOM 的 UTF-16 Markdown（.md）檔案。",
    replace: "要用這份檔案取代目前的筆記嗎？",
    privacy: "你的筆記只會保留在這台裝置。",
    empty: "請先在文件庫開啟筆記。",
    start: "開始練習",
    practiceMode: "練習模式",
    randomMode: "隨機",
    customMode: "自訂",
    randomHelp: "優先抽取未練習或較久未抽到的項目。仍套用已啟用的規則。",
    customHelp: "依規則與挖空類型選題，不依練習紀錄調整順序。",
    globalDraw: "新筆記的預設設定",
    localDraw: "這份筆記的設定",
    applyDefaults: "套用預設值",
    previewCount: "預覽題數",
    drawPreview: "出題預覽",
    zeroInclude: "包含規則篩選後沒有候選項目。",
    zeroExclude: "排除規則移除了所有候選項目。",
    zeroBase: "篩選前就沒有候選項目。請檢查挖空類型、Markdown 範圍與單詞篩選。",
    editSettings: "編輯設定",
    resetDraw: "重設出題",
    resetHelp: "重設會改回單詞 20% 並停用規則，保留已輸入的表示式。",
    returnNote: "返回筆記",
    candidates: (n: number) => n + " 個候選項目",
    selectedCount: (n: number) => "選出 " + n + " 題",
    aboveTarget: "已保留所有符合條件的手動標記，因此題數超過目標。",
    withinBudget: (target: number) => "依目前設定，目標為 " + target + " 題。",
    editCopy: "編輯副本",
    newNote: "新增筆記",
    analyzing: "正在分析文件…",
    cancelAnalysis: "取消分析",
    analysisFailed: "無法分析這份文件。",
    retryAnalysis: "重新分析",
    amount: "出題數量",
    percent: "百分比",
    amountCount: "項目數",
    itemsUnit: "題",
    fixed: "固定題數",
    everyItem: "全部",
    invalidPercent: "請輸入 1 到 100 的整數。",
    invalidCount: "請輸入正整數。",
    allHelp: "挖空所有符合條件的項目，包含短句。仍會套用排除條件。",
    shortfall: (actual: number, target: number) =>
      "目標 " + target + " 題，實際選出 " + actual + " 題。",
    context: "為保留閱讀脈絡，已減少單詞挖空數。",
    available: "符合條件的項目少於目標題數。",
    overlap: "已移除重疊的挖空位置。",
    clozeType: "挖空類型",
    word: "單詞",
    sentence: "句子",
    ruleStages: (before: number, included: number, retained: number) =>
      before +
      " 個候選項目 · 包含後 " +
      included +
      " 個 · 排除後 " +
      retained +
      " 個",
    ruleFailed: (n: number) => "規則 " + n + " 執行失敗。請編輯、停用或重試。",
    regexRules: "正規表示式規則",
    rule: "規則",
    enableRule: "啟用規則",
    removeRule: "移除規則",
    disableRule: "停用規則",
    editRule: "編輯規則",
    enabled: "啟用",
    disabled: "已停用",
    ruleType: "規則類型",
    include: "包含",
    exclude: "排除",
    extract: "擷取",
    pattern: "表示式",
    flags: "旗標",
    addRule: "新增規則",
    testRules: "測試規則",
    regexHelp:
      "輸入 JavaScript 正規表示式，省略兩端的斜線。擷取會將完整匹配內容加入自訂候選，略過空匹配。符合任一包含規則即可，未設包含規則時全部納入。排除規則優先。",
    ruleTimeout: (n: number) => "規則 " + n + " 執行逾時。請編輯、停用或重試。",
    badRule: (n: number) => "請先檢查規則 " + n + "。",
    invalidPattern: "表示式或旗標有誤。",
    spansMatched: (n: number) => n + " 個匹配位置",
    itemsMatched: (n: number) => n + " 個匹配項目",
    noRuleMatches: "找不到可練習的項目。請檢查規則匹配數和 Markdown 挖空範圍。",
    custom: "僅自訂",
    mixed: "混合",
    automatic: "自動出題類型",
    both: "單詞與句子",
    recognizeMarks: "辨識 {{答案}} 標記",
    allMarks: "練習程式碼外所有符合條件的標記。",
    reserveMarks:
      "保留所有符合條件的標記，即使超過目標題數。剩餘名額會自動補題。",
    literalMarks: "保留範本中的大括號原文。",
    disabledMarks: "請啟用標記或選擇其他挖空類型。",
    noMarks: "找不到可練習的標記。請確認挖空範圍，並在程式碼外加入 {{答案}}。",
    noMixed: "找不到可練習的項目。請確認挖空類型和範圍。",

    wordKeys: "按 Enter 檢查答案。",
    sentenceKeys: "按 Enter 換行，按 Ctrl 或 ⌘ 搭配 Enter 檢查答案。",
    noSentences: "找不到可練習的句子。請確認挖空範圍，或加入更多文字。",
    noWords: "找不到可練習的單詞。請確認挖空範圍和單詞篩選，或加入更多文字。",
    matching: "答案比對",
    strict: "嚴格比對",
    exact: "答案須與原文完全相同。",
    normalized: "正規化比對",
    ignoreCase: "忽略大小寫",
    trim: "忽略首尾空白",
    collapseWhitespace: "合併連續空白",
    foldWidth: "接受全形英文字母與數字",
    terminalPunctuation: "允許省略句尾標點（。？！. ? !）",
    filters: "單詞篩選",
    english: "略過常見英文停用詞",
    chinese: "略過常見中文停用詞",
    selection: "Markdown 挖空範圍",
    blocks: "區塊",
    inline: "行內文字",
    paragraph: "段落",
    list: "清單",
    quote: "引用",
    cell: "表格儲存格",
    heading: "標題",
    code: "程式碼區塊",
    plain: "一般文字",
    emphasis: "粗體與斜體",
    inlineCode: "行內程式碼",
    link: "連結文字",
    deleted: "刪除線文字",
    reference: {
      image: "圖片",
      blocked: "無法開啟圖片",
      loading: "正在載入圖片…",
      failed: "無法載入圖片。請檢查網路連線或網站的分享權限後重試。",
      offline: "目前離線。請重新連線後再載入此圖片。",
      load: "載入圖片",
      open: "開啟連結",
      contact:
        "要向下方網站要求這張圖片嗎？對方會收到圖片網址並得知你的 IP 位址。",
      visit: "要在新分頁開啟這個網址嗎？對方會收到該網址並得知你的 IP 位址。",
    },
    task: "工作項目狀態",
    reveal: "公布答案",
    revealKey: "公布答案（Alt+R）",
    forgotten: "遺忘",
    selfAssessed: "自評正確",
    markCorrect: "將我的答案標為正確",
    hint: "提示",
    hintKey: "提示（Alt+H）",
    hintInfo: ({ count, level, length }: HintInfo) =>
      length + " 個字元 · 提示 " + count + " 次 · 第 " + level + " 級",
    assistedLabel: "輔助回憶",
    assisted: "答對了！輔助回憶。",
    answer: "答案",
    replay: "重練原題",
    redraw: "重新抽題",
    itemCount: (n: number) => n + " 個練習項目",
    positionCount: (n: number) => n + " 個挖空位置",
    previous: "上一題",
    next: "下一題",
    errors: "答錯次數",
    pause: "暫停",
    paused: "練習已暫停",
    unfinished: "未完成的練習",
    documentHistory: "文件練習歷程",
    history: "練習歷程",
    noHistory: "尚無已完成的練習。",
    answered: "已作答",
    saving: "正在儲存練習結果…",
    statistics: "文件統計",
    ignoreItem: "忽略",
    undoIgnore: "取消忽略",
    ignoredItem: "已忽略",
    ignoredItems: "已忽略項目",
    noIgnored: "沒有已忽略項目",
    ignoreEffect:
      "忽略後，這份文件重新抽題時會略過相同挖空類型與答案的項目。原題與練習歷程都會保留。",
    weaknessLevels: "弱點等級",
    weaknessBasis:
      "只計最近五次已作答的首次結果，由舊到新排列。重試不影響等級。",
    weaknessRank:
      "同級先比較近期遺忘率，再比較提示使用率，較高者優先。兩者相同時，較久沒練習的排在前面。",
    includeNew: "列出未練習項目",
    removeNew: "只顯示歷程項目",
    levels: { high: "高", medium: "中", low: "低", new: "新項目" },
    reasons: {
      latestForgotten: "最近一次作答為遺忘。",
      frequentForgetting: "最近五次作答中至少遺忘三次。",
      recentForgetting: "近期曾經遺忘。",
      frequentAssistance: "近期至少有兩次輔助回憶。",
      infrequentHelp: "近期沒有遺忘，輔助回憶少於兩次。",
      noEvidence: "尚無已作答的首次結果。",
    },
    recalledLabel: "獨立回憶",
    customType: "自訂",
    lifetimeRecall: "累積獨立回憶率",
    recentRecall: "近期獨立回憶率",
    recentForgotten: "近期遺忘率",
    recentHints: "近期提示使用率",
    lastPractice: "上次練習",
    moreItems: "顯示更多項目",
    exportProgress: "匯出進度",
    reload: "重新載入",
    revisionConflict:
      "另一個分頁已更新這份文件。請先匯出本頁尚未儲存的內容，再重新載入。",
    invalidated: {
      upgrade: "另一個分頁要求升級資料庫，請重新載入以繼續。",
      deleted: "另一個分頁已刪除本機資料，請重新載入以重新開始。",
      replaced: "另一個分頁已取代文件庫，請重新載入以開啟新資料。",
    },
    takeOver: "接管練習",
    otherWriter: "另一個分頁正在進行這次練習。",
    confirmTakeOver: "要在此接續最新儲存的進度嗎？另一個分頁將停止作答。",
    progressFailed: "無法儲存練習進度。離開前請重試或匯出。",
    recoveryWarning:
      "這份明文復原檔包含筆記和學習資料，包括未完成的草稿。請妥善保管。確定要匯出嗎？",
    resume: "繼續練習",
    discard: "捨棄",
    confirmDiscard:
      "要捨棄這次練習嗎？本次進度會清除，不會更動文件庫目前的筆記。",
    finish: "結束練習",
    retryRound: "重試回合",
    finishRound: "結束回合",
    confirmDiscardRound: "要捨棄這個重試回合嗎？報告會保留先前的結果。",
    firstForgotten: "首次遺忘",
    recovered: "已恢復",
    remaining: "仍然遺忘",
    retryForgotten: "重試時遺忘",
    retryRounds: "重試回合數",
    retryRule: "重試答對、輔助回憶或自評正確都算已恢復。首次結果維持不變。",
    retryFirst: "重試遺忘項目",
    retryAgain: "重試剩餘項目",
    continueRetry: "繼續重試回合",
    done: "完成",
    completed: "練習已完成",
    completion: "完成率",
    duration: "練習時間",
    unanswered: "未作答",
    rates: {
      recalled: "獨立回憶率",
      assisted: "輔助回憶率",
      forgotten: "遺忘率",
      selfAssessed: "自評正確率",
      firstAttempt: "首次答對率",
      hintUse: "提示使用率",
    },
    rateBase: "以下比率只計入已完成的項目。沒有已完成項目時顯示破折號。",
    noWeakItems: "沒有符合條件的高、中等級弱點。可以沿用篩選條件改練隨機題。",
    startRandom: "開始隨機練習",
    weakOnly: "只練弱點",
    onlyHelp:
      "開始新的練習，只抽這份文件中高、中等級的弱點。符合條件的項目較少時不補題。",
    reviewTitle: "弱點複習",
    startReview: "開始弱點複習",
    reviewHelp:
      "沿用這份文件的設定開始新練習。目標為 70% 弱點，先抽高等級再抽中等級，另搭配 30% 其他項目。弱點不足時以其他項目補齊。",
    reviewMix: (weak: number, other: number) =>
      "弱點複習 · " + weak + " 題弱點 · " + other + " 題其他項目",
    weakAnswers: "需要複習的答案",
    noWeak: "沒有輔助回憶或遺忘的答案。",
    forgettingCount: "累積遺忘次數",
    progress: "作答進度",
    check: "檢查答案",
    correct: "答對了！",
    retry: "答案不正確，請再試一次。",
    emptyPractice: "目前沒有進行中的練習。",
    emptyReport: "完成練習後，即可在這裡查看報告。",
    characters: "個字元",
    placeholder: "在此貼上 Markdown 內容…",
    intro: "把 Markdown 筆記變成主動回憶練習。",
  },
};

function listenForLanguageChange(update: () => void) {
  window.addEventListener("languagechange", update);
  return () => window.removeEventListener("languagechange", update);
}

export function useLanguage() {
  const language = usePreferences((state) => state.language);
  const system = useSyncExternalStore(
    listenForLanguageChange,
    () => navigator.language,
  );
  const locale =
    language === "system"
      ? /^zh(-|$)/i.test(system)
        ? "zh-TW"
        : "en"
      : language;
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return messages[locale];
}
export type Labels = ReturnType<typeof useLanguage>;
