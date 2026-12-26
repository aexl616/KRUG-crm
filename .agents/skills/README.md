# KRUG CRM — Design Intelligence / Phase 1

Project-scoped **Codex Agent Skills** only. All three are vendored into `KRUG-crm/.agents/skills/`; no global Codex configuration, user-level skills, package dependencies, application code, or UI code were changed.

| Skill | Local entrypoint | Source / pinned upstream revision | License |
| --- | --- | --- | --- |
| Impeccable | `impeccable/SKILL.md` | `pbakaus/impeccable@6e7765487e0753ba4ac7fd9cd8af6b6086e7d78a`, source folder `.agents/skills/impeccable/` | Apache-2.0; see local `LICENSE` and `NOTICE.md` |
| Superdesign | `superdesign/SKILL.md` | `superdesigndev/superdesign-skill@f9f05cd988c247dce6c072eaf9ac6b162f2ffc4b`, source folder `skills/superdesign/` | MIT; see local `LICENSE` |
| Anti-AI-Slop-UI | `anti-ai-slop-ui/SKILL.md` | `rwcod/anti-ai-slop-ui@c0d1ecbc3833baa1fc8cae228925315ca1210ef1`, source root except upstream `.gitignore` | MIT; see local `LICENSE` |

## Project-only installation

- This commit contains the skill instructions, relative references, and supporting scripts as source files. Codex recognizes project-scoped Agent Skills under `.agents/skills/<skill-name>/SKILL.md`.
- Open **KRUG-crm** as the Codex working folder and refresh/restart the Codex session after pulling this commit. In Codex, look for `$impeccable`, `$superdesign`, and `$anti-ai-slop-ui` (or check `/skills`).
- None of the installers that use `-g` were run; no `~/.codex/`, `~/.agents/`, or global hooks were modified. Upstream `scripts/install_skill.py` is bundled as a reference only; do not run it for this project.
- No Impeccable automatic hook was activated by this patch. The `AGENTS.md` visual-patch process is mandatory; hook setup is a separate, explicitly authorized change.

## Smoke tests in a local KRUG-crm checkout

These are optional **local checks**, not commands executed on the user's own computer as part of this GitHub-only patch:

```bash
# All three skill manifests should exist:
test -f .agents/skills/impeccable/SKILL.md
test -f .agents/skills/superdesign/SKILL.md
test -f .agents/skills/anti-ai-slop-ui/SKILL.md

# A lightweight, optional lint capability bundled with Anti-AI-Slop-UI:
python3 .agents/skills/anti-ai-slop-ui/scripts/ui_lint.py --help

# Impeccable launcher: requires suitable local shell/runtime and may download its detection engine:
.agents/skills/impeccable/scripts/impeccable doctor

# Superdesign canvas workflows require a separately available CLI and account login:
# npx --yes @superdesign/cli@latest --version
# npx --yes @superdesign/cli@latest login
```

Only run Impeccable or Superdesign commands when an explicitly authorized design task needs them. Superdesign's `init` will generate `.superdesign/init/` after local authentication and environment setup; it is **not** pre-generated here, because Phase 1 forbids touching application UI and functionality. Some CLI operations may need network connectivity, browser authentication, or vendor services. No skills were executed against the live production CRM as part of this installation.

## Project invariants

Keep KRUG's dark, gray, orange visual identity. A visual patch is still governed by the existing **4-year rule**, patch-scoping rule, role restrictions, and booking/payment consistency requirements in root `AGENTS.md`. Never alter CRM UI/business logic/data/API as an installation side effect. Never modify the Mini App or Telegram bot from this repository's skill setup.
