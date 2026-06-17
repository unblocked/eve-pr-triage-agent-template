/**
 * The GitHub App webhook channel — the agent's only entry point.
 *
 * `githubChannel` verifies the webhook signature, mints the installation token
 * for its own calls, and for a dispatched pull-request turn it injects the PR
 * metadata and diff into context and posts the agent's final message back as a
 * comment. We opt into one event: a pull request being opened. `defaultGitHubAuth`
 * derives the session auth from the webhook (and stamps the repo, PR number, and
 * installation id into `auth.attributes`, which `apply_labels` reads).
 *
 * Credentials fall back to env vars (`GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`,
 * `GITHUB_WEBHOOK_SECRET`), so no `credentials` block is needed here. Point the
 * GitHub App webhook at `https://<deployment>/eve/v1/github` and subscribe to the
 * "Pull requests" event.
 *
 * Why we override `turn.started`: the channel's built-in handler does two things
 * on every dispatched turn — drop an `eyes` reaction AND check the repo out into
 * a sandbox (`getSandbox()` + clone) for the `read_file`/`grep`/`bash` tools.
 * This agent triages purely from the auto-injected PR diff (built via a GitHub
 * API call in dispatch, independent of the checkout) and has those tools
 * disabled, so the checkout is pure cost: a provisioned sandbox and a clone we
 * never read. Supplying a `turn.started` handler *replaces* the built-in, so we
 * keep the acknowledgement reaction and skip the checkout entirely.
 *
 * Note: on a `pull_request: opened` turn the reaction is a no-op — `thread.react`
 * targets the triggering comment, and an opened PR has none, so it silently does
 * nothing (verified in source + live). We keep the call anyway: it's harmless and
 * does the right thing if a comment/@mention dispatch is added later. For the
 * PR-open path the first visible signal is the triage comment.
 */
import { defaultGitHubAuth, githubChannel } from "eve/channels/github";

export default githubChannel({
  onPullRequest: (ctx, pullRequest) =>
    pullRequest.action === "opened" ? { auth: defaultGitHubAuth(ctx) } : null,
  events: {
    "turn.started": async (_data, channel) => {
      // Skip the default's sandbox checkout (unused here). The reaction no-ops on
      // an opened PR (no triggering comment) but acks comment/@mention turns.
      try {
        await channel.thread.react("eyes");
      } catch {
        // A failed reaction must never fail the triage; swallow it.
      }
    },
  },
});
