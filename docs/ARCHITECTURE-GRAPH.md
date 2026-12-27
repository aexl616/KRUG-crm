# KRUG CRM — architecture map (source-verified overview)

This map is a **manually authored overview** based on inspected repository files, not a Graphify analysis output. It names only code paths and edges grounded in directly inspected `index.html` script tags, client `API_URL` constants and Node.js `require()` imports. An accurate symbol-level graph will be generated locally by `graphifyy` in `graphify-out/`.

```mermaid
flowchart LR
    B["Studio operator / browser"] --> H["index.html"]
    H --> APP["app.js"]
    H --> DATA["data-store.js"]
    H --> FIN["finance.js"]
    H --> AUTH["crm-auth.js"]
    H --> SYNC["crm-cloud-sync.js"]
    H --> MINI["crm-miniapp-sync.js"]
    H --> CAL["crm-staff-schedule.js"]

    AUTH -->|API_URL| A_AUTH["api/crm-auth.js"]
    SYNC -->|API_URL| A_STATE["api/crm-state.js"]

    A_AUTH --> SBASE["api/_lib/supabase-server.js"]
    A_STATE --> SBASE
    A_STATE --> SC["sync-core.js"]
    A_STATE --> LEDGER["krug11.js"]

    PBOOK["api/bookings.js"] --> SBASE
    PBOOK --> TG["api/_lib/telegram-auth.js"]
    SBASE --> DB[("Supabase REST / RPC")]

    PUB["apps/miniapp/"] -.->|"separate client application"| PBOOK
    MIG["supabase/migrations/"] -.->|"schema maintained separately"| DB
```

**Source checks:** `index.html` contains the listed script `src` entries. `crm-auth.js` declares `/api/crm-auth`; `crm-cloud-sync.js` declares `/api/crm-state`. `api/crm-state.js` imports `./_lib/supabase-server`, `../sync-core`, `../krug11`; `api/crm-auth.js` imports `./_lib/supabase-server`; `api/bookings.js` imports `./_lib/supabase-server` and `./_lib/telegram-auth`. Dotted edges are conceptual deployment/schema relationships, not verified function calls.

**Not shown:** customer identities, credentials, API tokens, environment values, database records, production account identifiers, or generated graph source snippets. Do not publish the real `graphify-out/` without reviewing its contents.
