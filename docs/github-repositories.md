# GitHub repositories

This integration connects an explicitly selected GitHub repository to a Daftar project. It is
separate from Supabase's GitHub **sign-in OAuth App**, which only establishes identity.

## What works

- A workspace owner authorizes a GitHub App using state, server-held S256 PKCE, and a short-lived
  HttpOnly browser nonce. The attempt is single use and bound to the initiating live Daftar session
  and owner membership. Logout, expiry, replay, wrong-browser callbacks, and a disconnect while the
  exchange is in flight prevent saving a connection.
- Access and refresh tokens are encrypted with a server-held Fernet key. Provider tokens never
  enter browser JavaScript, localStorage, URLs, Git, or logs. Callback query strings are redacted.
- The owner lists accessible installations and their selected repositories, selects a repository,
  and confirms sharing its files with workspace members. Members cannot enumerate the owner's
  other repositories, change links, connect, or disconnect. Project access derives from its real
  workspace membership, independently of client-supplied workspace headers.
- Branches and files come from GitHub. Directory navigation stays at one commit until the reader
  refreshes or changes branch. Text is escaped, never rendered as HTML. Binary, oversized, symlink,
  submodule, and missing-content cases have explicit fallbacks. Empty repositories show no commits.
- Every browse checks that the installation is active, the repository is still selected, and its
  numeric identity matches. Removing selection, suspending/uninstalling the App, revoking the user
  token, or losing user access stops subsequent reads. Redirects to renamed repositories require
  owner re-selection rather than silently following credential-bearing requests elsewhere.
- Refresh tokens rotate under a database row lock and commit before downstream reads. Concurrent
  readers share one rotation. An ambiguous failed refresh is invalidated instead of replayed.
- Disconnect deletes encrypted credentials, pending attempts, and project associations in that
  workspace. It does not uninstall the GitHub App from the owner's account.

No repository writes, branch publication, PR creation, hosted execution, or webhook receiver is
included in this read-only slice. App keys for signing installation tokens are not required for
these user-token REST endpoints and are not stored. Future execution/publication must add their own
permission and approval boundaries. The existing local subscription runner remains separate.

## GitHub App configuration

Register a **GitHub App** with:

- Contents: **Read-only**; Metadata: **Read-only** (mandatory).
- No account, organization, administration, secret, workflow, issue, or PR permission.
- Expiring user authorization tokens enabled. Daftar also requests `offline_access`, which forces
  expiration without granting additional permissions.
- Webhooks disabled for this slice. Revocation/selection is checked through live API reads.
- Callback `http://localhost:8002/api/v1/github/auth/callback` in this development setup, without
  wildcard matching. Production needs the exact HTTPS backend callback.
- Optional setup URL `http://localhost:5175/app/team?github=installed` for local development.
- Any account may install the App, so independently authorized teams/organizations can use it.
  Each installer must choose the intended repositories; do not use all-repository access by default.

The prepared name is `Daftar Workspace rupeshhh007`. Its actual slug, App ID, Client ID, and secret
come from GitHub after the owner creates it. Do not reuse the Supabase sign-in App's credentials.
The owner must generate and enter the secret themselves; do not send it in chat.

From the checkout, run:

```bash
.venv/bin/python scripts/configure-github.py
```

The helper prompts for App ID, slug, Client ID and a hidden client secret, validates before writing,
preserves other settings and any existing encryption key, and atomically writes only
`.env.team.local` with mode 0600. Restart the team API afterward. Never change the encryption key
without a planned re-encryption or disconnect/reconnect: existing ciphertext needs the original key.

Equivalent server configuration (all private; no `VITE_` versions):

```dotenv
DAFTAR_GITHUB_APP_ID=<numeric-App-ID>
DAFTAR_GITHUB_APP_SLUG=<actual-App-slug>
DAFTAR_GITHUB_CLIENT_ID=<App-client-ID>
DAFTAR_GITHUB_CLIENT_SECRET=<App-client-secret>
DAFTAR_GITHUB_TOKEN_KEY=<Fernet-key>
DAFTAR_GITHUB_CALLBACK_URL=http://localhost:8002/api/v1/github/auth/callback
```

All five App/crypto settings are required together; invalid partial configuration fails startup.
Without configuration the UI explicitly shows setup is required. The API remains unavailable in
local-runner mode; it requires the real team session and CSRF protection.

## Use

Open **Team → GitHub → Connect GitHub**. Review the authorization on GitHub. Use **Select
repositories** to install the App on the chosen account with selected repositories, then refresh
Daftar. Open a real project → **Files → Choose repository**, choose the account and repository, and
confirm **Share with workspace**. Each project has one repository; owners can unlink it.

## Bounds and verification

REST calls use only fixed `github.com` token exchange and `api.github.com` read endpoints, no
redirect following or provider-supplied download/pagination URLs. Each response is capped at 4 MB;
text previews at 512 KiB; GitHub's Contents API limits directory listings to 1,000 entries. Lists
are paginated at 100. Revalidation scans up to 1,000 installations and 10,000 selected repositories;
very large installations need indexed installation-token membership checks before this limit can
be raised. In-flight requests already authorized before removal may finish; future requests fail.

Integration tests use separate owner/member/outsider sessions against PostgreSQL and explicit
GitHub transport fixtures. They cover encrypted persistence, project binding, commit pinning,
revocation, traversal rejection, replay/logout, concurrent refresh, disconnect races, and safe errors.
UI tests cover selection with sharing consent, member controls, escaped previews, stale responses,
permission errors, empty repositories, and disconnect confirmation. These are not a claim of a live
GitHub installation or a two-account team rehearsal; record those separately once configured.

Provider contracts: [GitHub App user tokens](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app),
[installations and selected repositories](https://docs.github.com/en/rest/apps/installations),
[rotating tokens](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/refreshing-user-access-tokens),
[repository contents](https://docs.github.com/en/rest/repos/contents).

Local setup on 26 October 2026: the owner registered the separate App and entered credentials
through the hidden helper. The team API restarted successfully and the real signed-in Team page
shows Connect GitHub and Select repositories. The owner completed authorization and GitHub returned to Daftar with the connected account shown.
The owner installed the App on their selected portfolio repository, approved creating Portfolio,
and explicitly approved sharing the private repository with Testing-2. The real Files page listed
its main-branch root at commit 32c2c3c and rendered README.md as escaped text. This verifies one
owner account end to end; the separate member-account rehearsal remains pending.
