/**
 * The agent's one GitHub write: apply triage labels to the pull request that
 * triggered the turn. Everything else the agent produces (the summary, risk,
 * and reviewer suggestions) is text in its final message, which the GitHub
 * channel posts as the PR comment — so this is the only side-effecting tool.
 *
 * The model is told (by the triage skill) to choose only labels from the
 * ruleset. This tool adds a hard gate in code: it fetches the labels that
 * actually exist in the repository and applies only the intersection. That
 * keeps the model from inventing labels and avoids the 422 GitHub returns for a
 * label that doesn't exist. Labels are written via the issues API (a PR shares
 * its issue number).
 */
import { defineTool } from "eve/tools";
import { z } from "zod";
import { githubRequest, githubTargetFromAuth } from "#lib/github.js";

interface RepoLabel {
  readonly name: string;
}

export default defineTool({
  description:
    "Apply triage labels to the pull request that triggered this turn. Pass the exact label names " +
    "from the triage ruleset. Labels that don't exist in the repository are ignored. Call this once, " +
    "after deciding the labels from the diff.",
  inputSchema: z.object({
    labels: z
      .array(z.string().min(1))
      .min(1)
      .describe("Exact label names from the triage ruleset to apply to this PR."),
  }),
  async execute({ labels }, ctx) {
    const target = githubTargetFromAuth(ctx.session.auth);

    // The hard gate: only labels that exist in the repo can be applied.
    const existing = await githubRequest<RepoLabel[]>({
      method: "GET",
      path: `/repos/${target.owner}/${target.repo}/labels?per_page=100`,
      installationId: target.installationId,
    });
    const existingNames = new Set(existing.map((label) => label.name));

    const requested = [...new Set(labels)];
    const applied = requested.filter((label) => existingNames.has(label));
    const skipped = requested.filter((label) => !existingNames.has(label));

    if (applied.length > 0) {
      await githubRequest({
        method: "POST",
        path: `/repos/${target.owner}/${target.repo}/issues/${target.issueNumber}/labels`,
        installationId: target.installationId,
        body: { labels: applied },
      });
    }

    return { applied, skipped };
  },
  toModelOutput(output) {
    const parts = [
      output.applied.length > 0 ? `Applied: ${output.applied.join(", ")}.` : "Applied no labels.",
    ];
    if (output.skipped.length > 0) {
      parts.push(`Ignored (no such label in repo): ${output.skipped.join(", ")}.`);
    }
    return { type: "text", value: parts.join(" ") };
  },
});
