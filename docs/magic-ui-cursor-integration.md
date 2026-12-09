# Magic UI + Cursor integration

## Cursor MCP

This repository includes a project-scoped Cursor MCP configuration at `.cursor/mcp.json` for the official Magic UI MCP server.

After pulling this branch and opening the repository folder in Cursor:
1. Restart Cursor or reload MCP servers.
2. Confirm `@magicuidesign/mcp` is connected.
3. Ask Cursor to search Magic UI patterns/components for visual references.

The official local CLI equivalent is:

```bash
pnpm dlx @magicuidesign/cli@latest install cursor
```

The CLI command writes Cursor MCP configuration on the machine where it is run. ChatGPT cannot execute that command inside the user's local Cursor installation; this repository config provides the project-scoped alternative.

## Important application architecture constraint

The production application is currently a single-file, vanilla HTML/CSS/JavaScript application (`index.html`). It does not currently have a React build, `package.json`, Tailwind setup, or shadcn/ui configuration.

Magic UI's registry components are React-oriented. Do not paste React/TSX components directly into `index.html`, and do not introduce a React migration, bundler, Tailwind, shadcn, or new runtime dependencies as part of a visual-only change without a separate migration plan and explicit review.

Use Magic UI MCP to discover interaction and visual patterns, then implement compatible equivalents with the existing HTML/CSS/JavaScript architecture.

## UI implementation guardrails

- Preserve existing application behavior, authentication, Supabase integration, data models, permissions, forms, calculations, reports, and print output.
- Prefer progressive enhancement and CSS-only effects where practical.
- Respect `prefers-reduced-motion`; avoid continuous decorative motion on data-heavy screens.
- Keep mobile layouts responsive and accessible, with visible focus states and adequate contrast.
- Do not add external scripts or send member, national-ID, payment, or beneficiary data to third-party services.
- Work in a feature branch and run the existing regression checks before opening a PR.
- Do not alter production database schemas, RLS, Auth, Edge Functions, or business data for UI work.
