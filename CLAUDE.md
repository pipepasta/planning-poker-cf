# CLAUDE.md

## Comments

- Write every code comment in English.
- Keep comments to the minimum. Add one only for a reason or constraint the code cannot show, and keep it to one line where possible.

## Checks

Run `pnpm check` and `pnpm test` before each commit. Run `pnpm test:e2e` when the UI or the connection changes.

## Property tests

`tests/worker/*.property.test.ts` and `address.test.ts` use fast-check 5. `assert` and `sample` are async: without `await`, a failing property passes. A failure prints a seed and path; pass them to `assert` to replay it.
