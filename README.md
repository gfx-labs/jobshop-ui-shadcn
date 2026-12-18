# jobshop-ui-shadcn

A chat-first Desk UI for [Jobshop](https://github.com/gfx-labs/jobshop), built with React 19, Vite, Tailwind CSS v4, and shadcn/ui (Radix primitives).

## Features

- **Chat-first workspace**: collapsible sidebar with live-grouped chats (`Working`, `Chats`, `Escalations`, `Archived`), `⌘K` new chat shortcut, rename/archive actions, context ticket/run picker, file & image attachments (including large paste conversion), and stop/interrupt controls.
- **Live streaming transcripts**: RAF-batched SSE (`/api/session/{id}/stream`) with coalesced text/reasoning blocks, collapsible tool-call cards, inline images, paginated history loading, and `jobshop://ticket/<id>` / `jobshop://session/<id>` link handling.
- **Attention & escalations**: filterable waiting queue with direct option answering (`POST /api/attention/answer`) and one-click escalation chat handoff (`POST /api/attention/chat`).
- **Work overview & ticket inspector**: live Runs and Tickets views with a slide-over right sheet (`GET /api/trace/{ref}`) to inspect descriptions, run steps, comments, watch live sessions, or attach references to chat.
- **Role & scope aware**: adapts to `viewer` / `operator` / `admin` roles and `desk.access.projects` scopes from `/api/whoami`.
- **Light & dark themes**: Zinc palette with system preference detection and manual toggle, built with strict Desk CSP compliance (zero inline scripts or styles, relative `./` asset paths).

## Development

Start a Jobshop Desk backend (defaults to `http://127.0.0.1:7480`, override with `DESK_TARGET`):

```bash
npm install
npm run dev
```

Run checks and tests:

```bash
npm run check
npm test
npm run build
```

## Serving with `jobshop desk`

Build the static bundle and point `jobshop desk` at `dist/`:

```bash
npm run build
jobshop desk --ui-dir "$PWD/dist"
```

## Nix flake

This repo exposes `packages.<system>.default` (and `packages.<system>.desk-ui`) containing the built static assets, matching `gfx-labs/jobshop-ui-p9`:

```nix
inputs.desk-ui-shadcn = {
  url = "github:gfx-labs/jobshop-ui-shadcn";
  inputs.nixpkgs.follows = "nixpkgs";
};
```
