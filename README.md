# oxlint `ignorePatterns` symlink walk reproduction

Minimal reproduction showing that `oxlint` 1.97.0 walks every path expanded by relative directory symlinks under folders listed in `.oxlintrc.json`'s `ignorePatterns`, while passing the identical glob via `--ignore-pattern` prunes those folders during the directory walk.

## What this reproduces

In a cycle-free directory DAG (`src/f0` through `src/f5`, where each `src/f<i>/uses/f<j>` is a relative symlink to `../../f<j>`) with `.oxlintrc.json`:

```json
{
  "ignorePatterns": ["**/uses"]
}
```

- **CLI flag control** (`oxlint --ignore-pattern '**/uses' --debug files`): 6 files collected, **0** `openat` calls under `/uses`.
- **Config `ignorePatterns` only** (`oxlint --debug files`): 6 files collected, **262** `openat` calls under `/uses`.

Because `apps/oxlint/src/lint.rs` drains `Walk::new(...).paths()` (with `.follow_links(true)` in `apps/oxlint/src/walk.rs`) before loading any config file, `root_config.ignore_patterns` only filters paths after the walk finishes. On larger cycle-free symlink DAGs (for example 2,473 links across 569 directories), the walk never finishes.

## Run locally

Requires Node.js, `strace`, and `oxlint` on `PATH` (or `OXLINT_BIN=/path/to/oxlint`):

```sh
node reproduce.ts --assert-pruned
```

The command exits 0 when both arms prune `/uses` during the walk (0 `openat` calls under `/uses`), and exits 1 when the config-only arm still walks `/uses`.

## Disclosure

This reproduction repository and its analysis were prepared with AI coding assistant help and reviewed by the repository owner.
