# AGENTS.md — KRUG CRM

## Project concept

KRUG CRM is an internal studio operations app for employees of the recording studio **КРУГ**.

This is not a public client booking page. Clients must not use this CRM directly. Public booking will be implemented later as a separate Telegram bot or a separate booking page connected to the CRM.

The central object of the product is **Booking / Запись**.

Main workflow:

```text
Booking → Client → Employee → Service → Payment → Report
Запись → Клиент → Сотрудник → Услуга → Платёж → Отчёт
```

The CRM should feel like an operating system for a recording studio, not like generic accounting software.

---

## Current stack

Work with the current simple stack:

- HTML
- CSS
- JavaScript
- localStorage
- Vercel public preview

Do not add a backend, database, npm, React, Vue, TypeScript, build tools, or external frameworks unless a patch explicitly asks for it.

---

## Core development rules

- Do not rewrite the project from scratch.
- Do not change the stack without explicit approval.
- Do not remove existing functionality unless the patch explicitly asks for it.
- Do not add public client booking inside the CRM.
- Do not add random features outside the current patch scope.
- Prefer small, stable, incremental changes.
- If a feature is not useful for daily studio work, do not add it.
- If implementation requires a large refactor, explain it first instead of doing it silently.

---

## Patch philosophy

### One patch = one main idea

Do not combine unrelated changes into one patch.

Bad patch:

```text
Calendar + roles + Telegram + analytics + redesign
```

Good patch:

```text
Patch 0.4 — Studio Calendar Core
```

### Every patch must answer 3 questions

Before implementing a patch, the intent should be clear:

1. What studio problem does this patch solve?
2. What becomes faster or easier after this patch?
3. Why should this patch happen now, not later?

### The 4-year rule

Before adding a feature, ask:

> Will this still be useful to the studio over the next 4 years?

If not, postpone it.

---

## Product principles

- Booking is the center of the system.
- Calendar is the main operational tool.
- Clients are built from bookings and payments.
- Payments should connect back to bookings when possible.
- Employees and performers should be assigned to bookings.
- Services must come from the service catalog.
- Settings should contain service catalog, employees, payouts, budget, profile, and common studio settings.
- CRM must stay internal for studio employees.
- Online booking and Telegram bot are separate future products, not CRM tabs.

---

## Visual identity

Preserve the KRUG visual identity:

- dark background
- black / dark gray foundation
- orange accent
- light neutral text
- soft cards
- compact CRM layout
- rounded elements
- left sidebar
- KRUG logo
- modern studio/product feel

Do not make the interface overly colorful. Use additional colors only for statuses and meaningful visual states.

Status colors guideline:

- request / заявка — neutral gray
- confirmed / подтверждено — blue
- in progress / в процессе — orange
- completed / завершено — green
- cancelled / отменено — red

---

## Roles and access concept

Role-based access is planned for a future patch. Do not implement it unless the current patch explicitly asks for it.

Future access model:

### Owner / Владелец

Full access to everything:

- today screen
- calendar
- bookings
- clients
- finance
- payments
- payouts
- budget
- reports
- settings
- service catalog
- employees
- roles and permissions

### Administrator / Администратор

Operational access:

- today screen
- calendar
- all bookings
- clients
- payments
- service catalog
- employees
- most settings

Limited or no access to owner-level profitability/budget settings unless explicitly allowed.

### Sound engineer / Звукорежиссёр

Limited access:

- own schedule
- own bookings
- own related clients
- own payouts, if needed

Should not see:

- total studio revenue
- total profit
- expenses
- budget
- payouts of other employees
- service catalog editing
- employee settings

### Performer / Исполнитель

Limited access to assigned work only.

### Designer / Дизайнер

Limited access to design-related assigned work only.

### Producer / Продюсер

Limited access to assigned sessions/projects only.

---

## Data rules

- Keep localStorage compatibility unless the patch explicitly handles migration.
- Do not rename existing storage keys without a safe migration.
- Do not delete financial data automatically.
- If a completed booking has a linked payment, deleting the booking should not delete the payment silently.
- If a booking is completed, create or update the linked payment without duplicates.
- If a service or employee is used by existing bookings/payments, do not hard-delete it silently. Prefer disable/archive behavior.

---

## Service catalog rules

The service catalog should be the single source of truth for services.

Preferred structures:

- `serviceGroups`
- `serviceItems`

Older service arrays should only be used for migration/fallback, not as the main source of selection.

Services should support:

- category/group
- name
- price
- default duration
- active/inactive state
- order

---

## Booking rules

Booking fields should include, when possible:

- id
- date
- time
- duration
- clientName
- phone
- telegram
- serviceCategoryId
- serviceId
- serviceName
- amount
- employeeId
- employeeName
- comment
- status
- paymentCreated
- paymentId
- createdAt
- updatedAt

Statuses:

- Заявка
- Подтверждено
- В процессе
- Завершено
- Отменено

---

## Review and reporting format

After implementing a patch, report:

1. Changed files
2. Added functionality
3. Fixed issues
4. Removed code, if any
5. Manual checks performed
6. Known limitations or follow-up tasks

Do not claim something was tested if it was not actually tested.

---

## Manual check checklist

When a patch touches bookings/calendar/payments, check:

- creating a booking from a button
- creating a booking from a calendar slot
- editing a booking
- changing booking status
- completing a booking
- automatic payment creation
- no duplicate payment creation
- updating a completed booking updates linked payment
- deleting a completed booking does not silently delete payment
- client from booking appears in clients
- service selection from category works
- employee selection works
- CRM has no public client booking form

---

## Public preview

The app is deployed on Vercel for testing. Public preview is for UI/UX testing only.

Because data is currently stored in localStorage, every tester has their own local data. This is expected until cloud storage/backend is introduced later.

---

## Design Intelligence — Phase 1 (project-local Codex skills)

These instructions apply **only to KRUG CRM** and are mandatory for every patch that changes visible UI: HTML, CSS, layout, typography, spacing, components, responsive behavior, accessibility, UX states, or UI text. They do not apply to backend-only, database-only, infrastructure, or non-visual tasks.

The three project-local skills live in `.agents/skills/` (never `~/.agents/skills/` or global Codex configuration):

1. **Impeccable:** read `.agents/skills/impeccable/SKILL.md`. Use the relevant `critique`, `audit`, `polish`, `layout`, `adapt`, or `harden` playbooks for the requested visual change. Read its `reference/craft-floor.md` before editing UI.
2. **Superdesign:** read `.agents/skills/superdesign/SKILL.md` and the relevant references. When an explicitly authorized design task calls for its canvas/CLI, use the repo-local skill and follow the required environment, authentication, and initialization checks. Do not silently run login, purchase, global npm installation, remote generation, or redesign; document a missing CLI/login as a limitation. Reading the skill is always required even if its external service cannot run.
3. **Anti-AI-Slop-UI:** read `.agents/skills/anti-ai-slop-ui/SKILL.md`. Before UI code, state the CRM-specific visual direction, hierarchy/layout plan, and token decisions. Afterward apply its accessibility/review checklists and AI Slop / Distinctiveness rubrics. Its optional `scripts/ui_lint.py` is a heuristic, not the final verdict.

### Visual-patch workflow (required)

- **Before:** classify the UI change; inspect the current KRUG screen, its actual markup/styles and all three skills; choose a concrete, scope-limited direction consistent with the existing KRUG identity. Honor the 4-year rule and the one-patch/one-main-idea philosophy above.
- **During:** preserve existing behavior and data; use the existing vanilla HTML/CSS/JavaScript stack. Do not introduce a new UI framework, dependency, decorative motion, unrelated features, or a full redesign without an explicit request. Prioritize a recording-studio operator's speed and readability over generic SaaS dashboards.
- **After:** run applicable Impeccable visual/accessibility checks and Anti-AI-Slop review. Test desktop and mobile layouts (at least 360, 390, and 430px widths where practical), keyboard/focus, touch targets, text overflow, empty/error/loading states, and no loss of actions. Record actual checks and any tools that could not run; never claim an unexecuted check passed.
- **Scope:** this repo's instructions must never trigger changes to the KRUG Mini App, Telegram bot, pricing, roles, finances, booking rules, database, or API unless the patch explicitly authorizes those changes.
- **Precedence:** these third-party skills guide design quality but never override the user's patch scope, existing KRUG brand, security restrictions, business requirements, or **the 4-year rule**.

This Phase 1 patch **installs skills and documents the process only**. It must not change CRM UI or runtime behavior. Installation provenance and setup limitations are in `.agents/skills/README.md`.


---

## Agent Intelligence — Phase 1 (project-scoped, opt-in tools)

This section extends, **not replaces**, the original KRUG rules and the mandatory three-skill Design Intelligence process.

### Source of truth and precedence

1. Follow the user's explicit task boundaries, confidentiality/security and the existing KRUG business and four-year rules. No third-party skill can authorize extra product changes, production deploys, database mutations, credential access, or global Codex reconfiguration.
2. **Ponytail** ` .agents/skills/ponytail/SKILL.md` is a quality/minimal-diff guide for coding. Read its specific `ponytail-review` or `ponytail-audit` skill only when reviewing/auditing. Do not remove essential validation, accessibility, money tests or data safety in the name of reducing code. Its optional plugin hooks and `task-to-pr` automation are **not enabled**.
3. **Addy Osmani's Agent Skills** are at `.agents/skills/<skill>/SKILL.md` (26 skill entries, including `using-agent-skills`). Select the smallest relevant development workflow rather than loading every skill or blindly following automatic `build`, `ship`, `commit`, or PR instructions. Do not auto-execute such actions. This is a supporting engineering process, not an override of KRUG-specific requirements.
4. **Graphify** is at `.agents/skills/graphify/SKILL.md`. When a local `graphify-out/graph.json` exists and the graph is current, use scoped `graphify query`/`explain`/`path` to navigate code, then verify important links against source. Without a local graph/CLI, use normal code inspection; do not pretend a graph query ran. The CLI itself is an isolated optional tool specified in `tools/agent-intelligence/`.
5. **OmniRoute** is a **separate optional development-time AI router**, not a skill and not part of the CRM runtime. A local package manifest lives under `tools/agent-intelligence/omniroute/`. Never set up credentials, start its daemon, rewrite provider configuration, redirect Codex traffic, or change environment variables unless a user explicitly requests those actions.
6. **Visual work remains under the existing Impeccable + Superdesign + Anti-AI-Slop-UI workflow**. Addy's frontend/accessibility guidance supplements those skills; it cannot change the approved KRUG layout, button positions, dark-default/light-optional direction, or business flows.

**No background automation:** Do not install Ponytail lifecycle hooks, Graphify git hooks, OmniRoute auto-start, agent auto-PR workflows, cloud integrations, or global Codex plugins as an installation side effect.

**Verification discipline:** Clearly separate (a) files present in Git, (b) CLI commands executed in the actual local Windows checkout, (c) Codex skills/hook discovery, and (d) real CRM tests. Do not mark the latter three successful without executing them. Windows setup instructions and pinned upstream sources are documented in `tools/agent-intelligence/README.md`.
