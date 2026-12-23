# Contributing

Open an issue before a large change.

```bash
npm ci
npm test                                 # 211 tests
npm run lint
npm run eval:privacy -- --set holdout    # held-out metrics
npm run build
```

## Rules of the house

- **Security first.** Never report content as protected if protection was not verified. Secrets can never be unticked. A leak always counts more than a false positive.
- **Never tune the engine on the held-out set** (`src/engine/eval/holdout.ts`). To fix a defect it reveals, add an equivalent case (other values, other wording) to the reference set `corpus.ts`.
- **No case-by-case fixes.** A rule must handle the family of cases, not a hard-coded value.
- **Synthetic data only** in corpora, tests and generators.
