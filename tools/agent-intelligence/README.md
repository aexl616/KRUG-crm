# Agent Intelligence — Phase 1 / KRUG CRM

This change is **project scoped**. It does not touch CRM HTML/CSS/JS, APIs, Supabase migrations, production dependencies, Mini App, Telegram bot, Vercel settings, or credentials.

## Installed in Git vs installed on Windows

| Component | Available after checkout | Needs local setup |
| --- | --- | --- |
| Ponytail | 7 project-local Codex skills | Native plugin commands/hooks optional and **not activated** |
| Addy Osmani Agent Skills | All 26 project-local skill entries and their references/scripts | Restart Codex to refresh skill discovery; no global installation |
| Graphify | Codex-compatible `graphify` skill and references | Python CLI `graphifyy==0.9.134` in isolated `.venv`; regenerate real graph locally |
| OmniRoute | Reproducible optional `omniroute@3.8.57` nested npm manifest | npm install in tool folder; daemon/provider routing **not started** |

### Verified upstream

- Ponytail: <https://github.com/DietrichGebert/ponytail> pinned at `c01848810e995f356b91dfcf5d1d24fa8c5dda67`. Original Codex plugin uses lifecycle hooks that must be enabled/trusted manually. This repo copies the Markdown skills only.
- Agent Skills: <https://github.com/addyosmani/agent-skills> pinned at `702dac3bb2282d8c88c003acb15070e21331cd08`. Its Claude-specific slash commands and hooks are not copied as executable integrations; Codex selects the underlying skills.
- Graphify: <https://github.com/Graphify-Labs/graphify> pinned at `64c17f0f08cccbb0ac08a538d5879ddf136c4352`; official Python distribution is **graphifyy** (double y), CLI command `graphify`. Python 3.11.5–3.14; Windows supported. <https://pypi.org/project/graphifyy/0.9.134/>
- OmniRoute: <https://github.com/cheaper-inference/omniroute>, checked release `3.8.57`, commit `01a96bde58ccc9907b280c2c043110f9c979e627`. Requires Node.js **>=22.22.2** according to its manifest. Windows npm installation supported. This is a separate **AI inference proxy**, not a Codex skill.

No standalone Windows terminal is connected to this GitHub patch session. File presence and upstream documentation were verified; **actual Windows CLI installation, hooks, UI discovery, and graphify extraction must be verified on the user's PC**.

## Local setup (Windows PowerShell)

Open the existing project folder `E:\Github\KRUG-crm` in PowerShell, check that Node.js >=22.22.2 and Python 3.11.5–3.14 are installed, then run:

```powershell
cd E:\Github\KRUG-crm
# After checking out the Agent Intelligence branch / merging the PR:
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\agent-intelligence\setup.ps1 -BuildGraph
```

The execution-policy override is **process-local**; it does not change Windows global policy. The script:

1. Installs the pinned optional OmniRoute package only under `tools/agent-intelligence/omniroute/node_modules`, with npm lifecycle scripts disabled.
2. Creates `tools/agent-intelligence/.venv` and installs the pinned Graphify Python package.
3. Runs `graphify extract . --code-only` and `graphify cluster-only . --no-label` to generate the **real** graph under `graphify-out/`. The `--code-only` run does not send source code to an LLM.
4. Prints versions and refuses to modify global Codex settings, provider routing or startup services. It does **not** run `graphify install`, `graphify hook install` or `omniroute configure`.

To install only one optional tool:

```powershell
.\tools\agent-intelligence\setup.ps1 -SkipOmniRoute -BuildGraph   # Graphify only
.\tools\agent-intelligence\setup.ps1 -SkipGraphify                 # OmniRoute only
```

Open `graphify-out\graph.html` locally in a browser to explore the generated graph. This folder is gitignored to avoid committing extracted paths or source-derived content without review. A small **manually verified architecture overview** is committed as `docs/ARCHITECTURE-GRAPH.md`; it is not misrepresented as output from a Graphify run.

## Smoke checks in the user's Windows checkout

```powershell
Test-Path .agents\skills\ponytail\SKILL.md
Test-Path .agents\skills\ponytail-review\SKILL.md
Test-Path .agents\skills\graphify\SKILL.md
Test-Path .agents\skills\spec-driven-development\SKILL.md
Test-Path .agents\skills\frontend-ui-engineering\SKILL.md
Test-Path .agents\skills\impeccable\SKILL.md
Test-Path .agents\skills\superdesign\SKILL.md
Test-Path .agents\skills\anti-ai-slop-ui\SKILL.md

& .\tools\agent-intelligence\.venv\Scripts\graphify.exe --version
& .\tools\agent-intelligence\.venv\Scripts\graphify.exe god-nodes --top 5
& .\tools\agent-intelligence\omniroute\node_modules\.bin\omniroute.cmd --version
```

Restart Codex with **this repo** open. Confirm it discovers the skill names, and test `$ponytail`, `$graphify`, and `@spec-driven-development` as supported by the installed Codex interface. Installed Markdown does not mean the vendor-specific native plugin/hook UI is installed.

## Conflicts and safety

- **Authority:** Root `AGENTS.md` + explicit task scope win over vendor skills. No surprise auto-builds, PR creation, deploys or provider changes.
- **Visual patch:** The existing three mandatory design skills take precedence over general Agent Skills frontend suggestions. Layout, left sidebar, button locations, and dark-by-default/light-optional theme are maintained unless separately authorized.
- **Runtime:** OmniRoute and Graphify are development tools. Neither is imported by `index.html`, API endpoints, Mini App, or bot.
- **Security:** Never pass API keys into the repository. Do not turn on remote graph backends, hooks, telemetry, OmniRoute dashboards, or upstream provider accounts automatically.
- **Windows:** `npm.cmd` avoids PowerShell's `npm.ps1` execution-policy issue. If npm install with `--ignore-scripts` doesn't yield a runnable CLI due to upstream optional native runtime requirements, report the failure and review the vendor installer; do not silently enable scripts or change Node settings.
