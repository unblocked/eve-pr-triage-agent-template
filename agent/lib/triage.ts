/**
 * Loads and validates `triage.yml`, the single source of truth for the triage
 * ruleset. Two consumers read from here so they never drift:
 *
 *   - the `triage` skill embeds the raw YAML into the model's context so it
 *     knows the label catalog, risk signals, and reviewer routing, and
 *   - the `apply_labels` tool reads the allowed label names to enforce that the
 *     model can only apply labels the ruleset defines.
 *
 * `triage.yml` lives at the project root. It is read at build time (when the
 * triage skill embeds the ruleset and validates it) from `process.cwd()`, which
 * is the project root during `eve build` / `eve dev`. Eve captures the resolved
 * skill markdown into the compiled manifest, so the ruleset reaches the model
 * with no runtime file read. Parsing is memoized.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

const LabelSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(""),
});

const ReviewerRuleSchema = z.object({
  paths: z.array(z.string().min(1)).min(1),
  suggest: z.array(z.string().min(1)).min(1),
});

const RiskSchema = z
  .object({
    levels: z.array(z.string().min(1)).default(["low", "medium", "high"]),
    signals: z.record(z.string(), z.array(z.string())).default({}),
  })
  .default({ levels: ["low", "medium", "high"], signals: {} });

const TriageConfigSchema = z.object({
  labels: z.array(LabelSchema).default([]),
  risk: RiskSchema,
  reviewers: z.array(ReviewerRuleSchema).default([]),
});

export type TriageConfig = z.infer<typeof TriageConfigSchema>;

const TRIAGE_YML_PATH = join(process.cwd(), "triage.yml");

let cache: { raw: string; config: TriageConfig } | null = null;

function load(): { raw: string; config: TriageConfig } {
  if (cache) return cache;
  const raw = readFileSync(TRIAGE_YML_PATH, "utf8");
  const config = TriageConfigSchema.parse(parseYaml(raw));
  cache = { raw, config };
  return cache;
}

/** The parsed, validated ruleset. */
export function loadTriageConfig(): TriageConfig {
  return load().config;
}

/** The raw YAML text, for embedding verbatim into the skill's context. */
export function triageRulesetYaml(): string {
  return load().raw.trim();
}
