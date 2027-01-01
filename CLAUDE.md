# CLAUDE.md

## Documents

- Write the README, everything in `docs/`, and code comments in English.
- Describe how things are now and why. Leave out history, plans, and progress, which belong in Git and pull requests.

## Comments

- Keep comments to the minimum. Add one only for a reason or constraint the code cannot show, and keep it to one line where possible.

## Checks

Run `pnpm check` and `pnpm test` before each commit. Run `pnpm test:e2e` when the UI or the connection changes.

## Property tests

`tests/worker/*.property.test.ts` and `address.test.ts` use fast-check 5. `assert` and `sample` are async: without `await`, a failing property passes. A failure prints a seed and path; pass them to `assert` to replay it.
