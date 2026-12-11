<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## GitHub Repository & Git Workflow Rules

- **Repository Name:** `The-Anatomy-of-Beauty`
- **Remote `origin`:** `https://github.com/Krishna00s/The-Anatomy-of-Beauty.git`
- **Branches:** Establish and maintain only two branches: `main` and `development`.
- **Active Local Branch:** Always use `development` as the active local working branch.
- **Tracked vs. Excluded Assets:**
  - Keep original ZIP archives inside `Docs/` excluded from Git tracking.
  - Keep prepared WebP frame assets (`public/sequences/**/frames/*.webp`), manifests (`public/sequences/**/manifest.json`), source code, configuration files, and asset preparation scripts trackable.

### Git Identity & Authentication

- Use repository-local Git identity only (never modify global Git configuration or interfere with credentials belonging to other projects):
  - `user.name`: `krishna00s`
  - `user.email`: `thisiskrishnaa2@gmail.com`
- Use the existing local Git credential manager for authentication. Do not request new credentials unless existing authentication fails.
- Never expose, extract, print, or commit passwords, personal access tokens, or authentication secrets.

### Publishing Protocol

- **Never** push or merge changes unless the project owner explicitly says `"push to github"`.
- Never overwrite existing remote history or force-push.
- Handle initial publication safely if the remote repository is empty.
- If authentication, build verification, or merge conflicts prevent completion, stop immediately and report the issue.

Only when the project owner explicitly says `"push to github"`:

1. Verify and commit the pending changes on `development`.
2. Push `development` to `origin`.
3. Merge the verified `development` branch into `main`.
4. Push `main` to `origin`.
5. Return to `development`.
