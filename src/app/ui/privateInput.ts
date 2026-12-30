// Ask the browser to keep note text, search terms, rules and drafts out of
// completion and spelling services. System keyboards can have separate policies.
export const privateInput = {
  autoComplete: "off",
  autoCorrect: "off",
  spellCheck: false,
} as const;
