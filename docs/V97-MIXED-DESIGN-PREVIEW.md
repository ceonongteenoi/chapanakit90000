# V97 Mixed Design Preview

Preview-only redesign for the existing Thai funeral association application.

## Design direction

- **Premium Dark:** deep navy/teal navigation and login hero for a confident, high-trust identity.
- **Swiss Minimal:** white workspace surfaces, restrained borders, clear typography, and disciplined spacing.
- **Modern Government 2.0:** accessible teal action color, readable status states, and document-friendly tables.

## Scope and safety

- Adds `mixed-design-preview.css` and one stylesheet link in `index.html`.
- Styles existing application selectors across the current pages; it does not replace page markup.
- No application JavaScript, data model, Supabase, Neon, authentication, RLS, policies, database records, or environment settings are changed.
- Responsive rules cover mobile and desktop. Reduced-motion and print rules are included.
- This branch is for Vercel Preview only. Do not merge to `main` or promote to Production until the user approves after review.

## Validation

Run:

```sh
node --test tests/v97-mixed-design.test.mjs
```

The tests verify stylesheet ordering, responsive/accessibility coverage, and that the visual layer does not introduce application logic.
