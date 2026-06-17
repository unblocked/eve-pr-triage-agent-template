/**
 * GitHub App access for tools.
 *
 * The GitHub channel authenticates its own calls (the eyes reaction, posting the
 * reply, fetching the PR diff) with an installation token it mints internally —
 * but that machinery is not on the channel's public surface, and a tool's `ctx`
 * does not expose the channel's GitHub handle. So a tool that writes to GitHub
 * (here: applying labels) authenticates itself.
 *
 * It does not have to *discover* the installation, though: the channel already
 * stamped the installation id, repository, and PR number into the session auth
 * attributes (via `defaultGitHubAuth`). This module reads those, performs the
 * standard GitHub App JWT -> installation-token exchange with `node:crypto` (no
 * extra dependency), caches the token in process, and exposes a small REST
 * helper. Tokens are redacted from any error text.
 */
import { createSign } from "node:crypto";

const GITHUB_API = "https://api.github.com";
const API_VERSION = "2022-11-28";

/** The GitHub conversation a tool acts on, derived from session auth. */
export interface GitHubTarget {
  readonly owner: string;
  readonly repo: string;
  /** Issue number; for a PR this is the same number labels are written against. */
  readonly issueNumber: number;
  readonly installationId: number;
}

/** Minimal shape of `ctx.session.auth` this module reads. */
interface SessionAuthLike {
  readonly initiator: { readonly attributes: Readonly<Record<string, string | readonly string[]>> } | null;
  readonly current: { readonly attributes: Readonly<Record<string, string | readonly string[]>> } | null;
}

function readAttr(
  attributes: Readonly<Record<string, string | readonly string[]>> | undefined,
  key: string,
): string | undefined {
  const value = attributes?.[key];
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value[0];
  return undefined;
}

/**
 * Resolve the repo, PR/issue number, and installation id the GitHub channel
 * placed on the dispatched session. Throws if called outside a GitHub-triggered
 * turn (e.g. from the dev REPL), where these attributes are absent.
 */
export function githubTargetFromAuth(auth: SessionAuthLike): GitHubTarget {
  const attributes = (auth.initiator ?? auth.current)?.attributes;
  const repository = readAttr(attributes, "repository");
  const number = readAttr(attributes, "pull_request_number") || readAttr(attributes, "issue_number");
  const installationId = readAttr(attributes, "installation_id");

  if (!repository || !repository.includes("/")) {
    throw new Error(
      "No GitHub repository on the session. This tool only runs on GitHub-triggered turns.",
    );
  }
  if (!number) throw new Error("No pull request or issue number on the session.");
  if (!installationId) throw new Error("No GitHub installation id on the session.");

  const [owner, repo] = repository.split("/");
  return { owner, repo, issueNumber: Number(number), installationId: Number(installationId) };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Configure the GitHub App credentials.`);
  return value;
}

/** Hosted env vars often store the PEM with escaped newlines; restore them. */
function normalizePrivateKey(key: string): string {
  return key.includes("\\n") ? key.replace(/\\n/g, "\n") : key;
}

/** Short-lived RS256 GitHub App JWT, signed with the app private key. */
function appJwt(): string {
  const appId = requireEnv("GITHUB_APP_ID");
  const privateKey = normalizePrivateKey(requireEnv("GITHUB_APP_PRIVATE_KEY"));
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  // `iat` backdated 60s for clock skew; `exp` within GitHub's 10-minute ceiling.
  const payload = Buffer.from(
    JSON.stringify({ iat: now - 60, exp: now + 9 * 60, iss: appId }),
  ).toString("base64url");
  const signature = createSign("RSA-SHA256").update(`${header}.${payload}`).sign(privateKey).toString("base64url");
  return `${header}.${payload}.${signature}`;
}

const tokenCache = new Map<number, { token: string; expiresAt: number }>();
const REFRESH_SAFETY_MS = 60_000;

/** Mint (and cache) an installation access token for `installationId`. */
async function installationToken(installationId: number): Promise<string> {
  const cached = tokenCache.get(installationId);
  if (cached && cached.expiresAt - REFRESH_SAFETY_MS > Date.now()) return cached.token;

  const res = await fetch(`${GITHUB_API}/app/installations/${installationId}/access_tokens`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${appJwt()}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": API_VERSION,
    },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `Failed to mint a GitHub installation token (${res.status} ${res.statusText})${detail ? `: ${detail}` : ""}`,
    );
  }
  const data = (await res.json()) as { token: string; expires_at: string };
  tokenCache.set(installationId, { token: data.token, expiresAt: Date.parse(data.expires_at) });
  return data.token;
}

export function redactToken(text: string, token: string): string {
  return token ? text.split(token).join("***") : text;
}

/** Call a GitHub REST path with installation-token auth. Throws on non-2xx. */
export async function githubRequest<T = unknown>(opts: {
  readonly method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  readonly path: string;
  readonly installationId: number;
  readonly body?: unknown;
}): Promise<T> {
  const token = await installationToken(opts.installationId);
  const res = await fetch(`${GITHUB_API}${opts.path}`, {
    method: opts.method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": API_VERSION,
      ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      redactToken(
        `GitHub ${opts.method} ${opts.path} failed (${res.status} ${res.statusText})${detail ? `: ${detail}` : ""}`,
        token,
      ),
    );
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
