# Add organizational context to PR triage with Unblocked

This demo shows how little application code it takes to give an AI pull-request
triage agent organizational memory with
[Unblocked](https://getunblocked.com) and the
[@getunblocked/sdk](https://www.npmjs.com/package/@getunblocked/sdk).

It starts from Vercel's
[Eve PR triage agent template](https://github.com/vercel-labs/eve-pr-triage-agent-template),
which already receives GitHub webhooks, reads the PR diff, applies labels, and
posts a structured review comment. This fork adds one required step before that
normal triage turn:

```text
live PR → focused organizational questions → Unblocked research → Eve triage
```

Unblocked is not an optional model tool in this demo. The application always
awaits it before triage. If organizational context cannot be prepared, the agent
fails closed and explains that the PR was not triaged.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?project-name=eve-pr-triage-agent-template&repository-name=eve-pr-triage-agent-template&repository-url=https%3A%2F%2Fgithub.com%2Funblocked%2Feve-pr-triage-agent-template%2Ftree%2Fmain)

## Why the extra pass exists

The PR that triggered the agent is still open, so it may not exist in
Unblocked's indexed history yet. Eve can see the live title, description, and
patch; Unblocked knows the organization's prior decisions, incidents,
documentation, messages, issues, and merged work.

The first model pass turns bounded excerpts from the live PR into two to four
questions about that history. The Unblocked SDK researches those questions. Eve
then receives both the current PR and the returned organizational context for
its normal triage pass.

Every GitHub comment includes an `Organizational context` section. It contains
only claims returned by Unblocked that actually informed triage. When nothing
was relevant, it says:

```text
Empty — no relevant organizational context was found.
```

## The integration

The application change is intentionally small:

- add the Unblocked SDK and `UNBLOCKED_API_TOKEN`;
- share one model constant between question generation and triage;
- add one bounded helper that formulates questions and calls Unblocked;
- await that helper in Eve's existing `onPullRequest` hook;
- tell triage to use—and visibly report—the Unblocked context.

See [the exact integration diff](./docs/unblocked-integration.md) for the files,
code path, limits, and design decisions.

## Set up Unblocked

1. Sign in to [Unblocked](https://getunblocked.com) and connect the GitHub
   repositories and any other organizational sources you want the agent to use.
2. In Unblocked, open **Settings → API Tokens** and create a Personal or Team
   Access Token. Scope it to the data sources this agent should be able to read.
   The [Unblocked API quickstart](https://docs.getunblocked.com/api-reference/quickstart)
   walks through token creation.
3. Add the token to your deployment as `UNBLOCKED_API_TOKEN`. Never commit it or
   expose it to the model.

That is the complete Unblocked-specific setup. The SDK reads the token from the
environment and sends it as a bearer token from server-side application code.

## Run locally

This repository uses Bun:

```bash
bun install
bun run typecheck
bun run build
bun run dev
```

Copy `.env.example` to `.env.local` and provide the credentials needed for the
flow you are testing. A linked Vercel project can authenticate gateway model ids
through OIDC; otherwise set an AI Gateway or direct-provider credential.

## Deploy and connect GitHub

### 1. Deploy

Use the **Deploy with Vercel** button above, or deploy with the CLI:

```bash
bunx vercel@latest link
bunx vercel@latest deploy --prod
```

The GitHub webhook must reach the production deployment. Disable Vercel
Authentication for production if Deployment Protection would intercept public
webhook requests.

### 2. Create a GitHub App

Create a GitHub App and configure:

- **Webhook URL:** `https://<deployment>/eve/v1/github`
- **Repository permissions:**
  - Pull requests: **Read & write**
  - Contents: **Read-only**
  - Metadata: **Read-only**
- **Subscribe to events:** Pull request

Generate a private key, then install the App on the repositories you want it to
triage. To install a personally owned App on an organization, make the App
public under **Advanced → Danger zone**, then install it on that organization.

### 3. Configure production secrets

Add these in Vercel under **Project → Settings → Environment Variables**:

| Variable | Purpose |
| --- | --- |
| `UNBLOCKED_API_TOKEN` | Required organizational research |
| `GITHUB_APP_ID` | GitHub App identity |
| `GITHUB_APP_PRIVATE_KEY` | Signs short-lived installation tokens |
| `GITHUB_WEBHOOK_SECRET` | Verifies GitHub webhook signatures |
| `GITHUB_APP_SLUG` | Optional; only needed for future mention-driven turns |

The default model id is routed through Vercel AI Gateway. A linked Vercel
project uses OIDC, so there is no separate agent API key to manage. Outside that
path, set `AI_GATEWAY_API_KEY` or configure a direct provider model and its key.

Redeploy after changing environment variables:

```bash
bunx vercel@latest deploy --prod
```

### 4. Test

Open a brand-new PR in a repository where the GitHub App is installed. The demo
handles only `pull_request: opened`; closing and reopening emits `reopened` and
does not trigger it. To retry the same event, redeliver the original `opened`
delivery from the GitHub App's **Advanced → Recent deliveries** page.

The agent should post one comment containing:

- Summary
- Organizational context
- Key changes, when useful
- Risk
- Review focus
- Labels
- Suggested reviewers

Labels remain best-effort. The agent applies only labels that both fit the
change and already exist in the repository.

## Troubleshooting

- **Trace a delivery end to end:** filter Vercel Runtime Logs for
  `[unblocked:pr-triage]`. Structured events cover PR receipt, question
  generation, Unblocked requests, triage dispatch, model steps, completion, and
  failures. Set `LOG_UNBLOCKED_CONTEXT=true` to include full Unblocked queries
  and responses; these may contain sensitive organizational context.
- **Webhook never reaches the app:** check GitHub App **Recent deliveries** and
  confirm Vercel Deployment Protection is not intercepting production.
- **The PR gets a context failure comment:** inspect Vercel **Runtime Logs** for
  `POST /eve/v1/github`; Unblocked API errors include an `x-request-id`.
- **GitHub diff context returns 403:** grant the App **Contents: Read-only**,
  approve the permission change on the installation, and redeliver the webhook.
- **Model authentication fails:** link the Vercel project for AI Gateway OIDC or
  set the appropriate model credential.

Health check:

```bash
curl https://<deployment>/eve/v1/health
```

## Customize triage

[`triage.yml`](./triage.yml) remains the single ruleset for labels, risk signals,
and reviewer routing. It is embedded at build time, so redeploy after changing
it. Missing repository labels are skipped instead of failing triage.

## Background and credits

The GitHub agent, webhook handling, PR context, comment delivery, and label tool
come from Eve. The Unblocked integration is deliberately layered on top as one
small, reviewable commit.

- [Original Vercel Labs template](https://github.com/vercel-labs/eve-pr-triage-agent-template)
- [Vercel guide: Build a GitHub agent with Eve](https://vercel.com/kb/guide/github-agent-eve)
- [Unblocked](https://getunblocked.com)
- [Unblocked TypeScript SDK](https://www.npmjs.com/package/@getunblocked/sdk)
- [Unblocked API quickstart](https://docs.getunblocked.com/api-reference/quickstart)
