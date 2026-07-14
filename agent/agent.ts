import { defineAgent } from "eve";
import { MODEL } from "#lib/model.js";

export default defineAgent({
  // Sonnet balances diff-reading quality against cost for high-volume triage.
  // For cheaper, faster triage, drop to a smaller tier (e.g. anthropic/claude-haiku-4.5).
  model: MODEL,
  modelContextWindowTokens: 1_000_000,
});
