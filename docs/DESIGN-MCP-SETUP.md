# Design MCP setup for the 4 Tambons Cremation website

This repository configures three workspace MCP servers for Cursor:

- **Figma** (`https://mcp.figma.com/mcp`): inspect and work with design files. Sign in and grant access when Cursor prompts.
- **21st MCP** (`https://21st.dev/api/mcp`): discover and generate UI components. Sign in when prompted. Hosted generation depends on the 21st.dev account's enabled access; an API key can be configured in Cursor locally if OAuth is unavailable. Never commit API keys.
- **Playwright MCP** (`@playwright/mcp`): browser automation for checking Preview pages. Requires Node.js 20 or newer; the browser is downloaded on first use.

## Activate in Cursor

1. Merge this PR only after reviewing it, then pull the updated branch into your local project.
2. Open the project folder in Cursor.
3. Open **Cursor Settings → Tools & MCP** and refresh/restart MCP servers if needed.
4. Connect **Figma** and **21st** and complete each sign-in/authorization prompt.
5. Start **Playwright**. Allow its first run to install the browser runtime.
6. Confirm all three servers show as connected before asking the coding agent to use them.

## Safety and project boundaries

- This file configures workspace MCP endpoints; it does not install software on another device or authorize accounts automatically.
- Use a Vercel Preview URL for browser testing. Do not point automated tests at Production for destructive actions.
- Keep Supabase Production, member records, payment records, credentials, RLS, and schema unchanged during visual design work.
- The website currently uses vanilla HTML/CSS/JavaScript. Components sourced from React/Tailwind libraries must be adapted to the existing stack; do not migrate frameworks without separate approval.
- Do not store Figma tokens, 21st.dev API keys, or other secrets in this repository.
