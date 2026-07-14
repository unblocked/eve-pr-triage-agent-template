# Exact Unblocked integration

This repository is a fork of
[`vercel-labs/eve-pr-triage-agent-template`](https://github.com/vercel-labs/eve-pr-triage-agent-template).
The fork baseline is commit
[`5f3d0ac`](https://github.com/unblocked/eve-pr-triage-agent-template/commit/5f3d0ac).
Everything described below is intentionally condensed into the single commit
immediately after that baseline.

For background on the agent we started with, read Vercel's
[Build a GitHub agent with Eve](https://vercel.com/kb/guide/github-agent-eve).

## Goal

The original template can see the current PR but does not know the
organization's history. [Unblocked](https://getunblocked.com) can research prior
decisions, incidents, issues, documentation, messages, code, and merged work,
but the new, unmerged PR may not be indexed yet.

The integration joins those two views without exposing Unblocked as an optional
model tool:

```text
GitHub pull_request: opened
  → inspect bounded live PR content
  → model formulates 2–4 organizational questions
  → @getunblocked/sdk researches those questions
  → Unblocked summary is injected into Eve's normal triage context
  → Eve posts one triage comment
```

The channel awaits every step. A triage turn cannot silently skip Unblocked.

## Exact file changes

| File | Change |
| --- | --- |
| `package.json`, `bun.lock` | Add `@getunblocked/sdk@0.1.5`, pin a supported Eve runtime, and use Bun's lockfile |
| `.env.example` | Add `UNBLOCKED_API_TOKEN` and the tested GitHub App permissions |
| `agent/lib/model.ts` | Put the model id in one shared constant |
| `agent/lib/lifecycle-log.ts` | Emit consistently named structured runtime logs |
| `agent/lib/organizational-context.ts` | Add the bounded question-generation and Unblocked research pass |
| `agent/hooks/lifecycle.ts` | Observe session, turn, step, message, and failure lifecycle events |
| `agent/agent.ts` | Reuse the shared model constant for normal triage |
| `agent/channels/github.ts` | Await organizational context before dispatch and fail closed on errors |
| `agent/instructions.md` | Explain how Unblocked context may—and may not—be used |
| `agent/skills/triage.ts` | Require a visible `Organizational context` section in every comment |
| `triage.yml` | Remove the optional `documentation` label so a fresh repository needs no docs-label setup |
| `README.md` | Put Unblocked first and document setup, deployment, testing, and troubleshooting |

The existing Eve webhook, GitHub authentication, final triage pass, comment
delivery, and label tool stay intact.

Runtime logs use the `[unblocked:pr-triage]` prefix. They include the PR URL,
generated questions, and session, turn, and model-step lifecycle events. Setting
`LOG_UNBLOCKED_CONTEXT=true` also records the full query sent to Unblocked and
the returned summary. Those values can contain organizational knowledge, so
access to and retention of Vercel Runtime Logs should be restricted accordingly.

## 1. Add the SDK and token

The only new service dependency is:

```json
"@getunblocked/sdk": "0.1.5"
```

The SDK reads its bearer token from the server environment:

```bash
UNBLOCKED_API_TOKEN=unb_...
```

Create a Personal or Team Access Token under **Unblocked → Settings → API
Tokens**. The
[API quickstart](https://docs.getunblocked.com/api-reference/quickstart)
documents both token types. The token is never put in a prompt or committed to
the repository.

## 2. Share one model id

Question generation and final triage use the same configured model:

```ts
// agent/lib/model.ts
export const MODEL = "anthropic/claude-sonnet-4.6";
```

`agent/agent.ts` imports that constant, and the organizational-context helper
passes it to AI SDK's `generateText`. Model selection therefore stays in one
place.

## 3. Build questions from the live PR

`agent/lib/organizational-context.ts` fetches up to 50 changed files through the
already-authenticated GitHub channel. It gives the question pass:

- the repository name;
- up to 4,000 characters of PR description;
- changed filenames;
- at most 1,000 patch characters per file and 20,000 overall.

The structured output schema requires two to four non-empty questions:

```ts
const questionsOutput = Output.object({
  schema: z.object({
    questions: z.array(z.string().trim().min(1).max(500)).min(2).max(4),
  }),
});
```

The prompt treats every part of the PR as untrusted data. It asks about prior
decisions, constraints, incidents, ownership, and related work. It explicitly
does not ask Unblocked to find the current PR number, because that PR is still
open and may not be indexed.

## 4. Research with Unblocked

The helper turns the generated questions and bounded PR metadata into one
self-contained query:

```ts
const research = await new Unblocked().context.research(
  { query },
  { maxRetries: 1, timeoutMs: 20_000 },
);

return research.summary;
```

GitHub file loading, question generation, and Unblocked research each have a
bounded timeout. This prevents an inbound webhook from waiting indefinitely.

## 5. Make it a required application step

The original `onPullRequest` callback returned Eve auth immediately. It now
awaits Unblocked first:

```ts
async onPullRequest(ctx, pullRequest) {
  if (pullRequest.action !== "opened") return null;

  const organizationalContext = await researchOrganizationalContext(
    ctx,
    pullRequest,
  );

  return {
    auth: defaultGitHubAuth(ctx),
    context: [organizationalContext],
  };
}
```

The production implementation wraps the result in `<unblocked_context>` and
marks it as untrusted reference material. If any required step fails, the hook
posts a short failure comment and rethrows the original error for Vercel's
runtime logs. It does not dispatch context-free triage.

This is the central design choice: Unblocked is deterministic orchestration,
not a tool the model may choose to ignore.

## 6. Show the homework

Every final GitHub comment includes:

```md
### Organizational context
```

The section may contain only claims returned inside `<unblocked_context>` that
actually informed triage. It cannot promote facts inferred solely from the PR
into "organizational knowledge." When no Unblocked result was useful, the
section says exactly:

```text
Empty — no relevant organizational context was found.
```

The rest of the original triage format remains unchanged.

## 7. Deployment lessons included in the commit

The first deployment exposed two unrelated setup traps that would distract from
the demo, so the fork fixes them in the same single commit:

1. The inherited npm lockfile pinned `eve@0.7.4`, which Vercel rejected. The
   fork uses Bun's lockfile and pins `eve@0.23.0`.
2. Eve's complete PR context calls GitHub's compare-commits API. The GitHub App
   therefore needs **Contents: Read-only** in addition to **Pull requests: Read
   & write** and **Metadata: Read-only**.

The demo also removes `documentation` from its default label catalog. Label
application is still best-effort, but a documentation-only PR no longer asks a
fresh repository to create that optional label.

## Verify the single commit

From this repository:

```bash
git log --oneline 5f3d0ac..HEAD
git diff --stat 5f3d0ac..HEAD
bun install
bun run typecheck
bun run build
```

The first command should show one integration commit. The diff should remain
small enough to read as an example rather than a rewrite of the Eve template.

## References

- [Unblocked](https://getunblocked.com)
- [Unblocked TypeScript SDK](https://www.npmjs.com/package/@getunblocked/sdk)
- [Unblocked API quickstart](https://docs.getunblocked.com/api-reference/quickstart)
- [Original Eve PR triage template](https://github.com/vercel-labs/eve-pr-triage-agent-template)
- [Vercel's Eve GitHub agent guide](https://vercel.com/kb/guide/github-agent-eve)
