# Release process

AriadneBuddy is distributed from GitHub as source and platform-specific desktop
artifacts. The root and runtime packages remain private and are not npm releases.

## 1. Version bump

Bump `version` in both `package.json` files (root and `runtime/package.json`),
update `package-lock.json`, `CITATION.cff` (`version` and `date-released`), and
add a `## [x.y.z-n] - YYYY-MM-DD` heading to `CHANGELOG.md`.

The repository check verifies version consistency across the root package,
runtime package, lockfile, citation, changelog, adapter, and READMEs. The version
must remain a numbered beta SemVer.

## 2. Full gate

```bash
npm run check
npm run build
npm audit --audit-level=low
npm run audit:runtime
python3 -m py_compile runtime/backend/ariadne_cli.py
```

`npm run check` runs syntax checks, lint, typecheck, unit tests, Python adapter
tests, desktop startup, packaging, MCP smoke, research smoke, Web smoke, license
checks, and repository/theme/desk contracts.

`npm run check:repo` runs:

```bash
node scripts/check-repository.mjs
node runtime/scripts/check-theme-contract.mjs
node runtime/scripts/check-desk-contract.mjs
```

The repository check rejects tracked `engine/` paths and runtime data
directories, and validates the Ariadne-owned Web assets and runtime package.

## 3. Icons and brand

Only touch brand sources; never edit generated artifacts:

```bash
python3 scripts/make_ariadne_logo.py
python3 scripts/make_icons.py
iconutil -c icns build/icon.iconset -o build/icon.icns
python3 scripts/make_readme_logo.py
npm run build:web
```

`runtime/scripts/build-web.mjs` synchronizes themed workspaces, the shared
appearance layer, the canonical mark, and the favicon into `runtime/web`.

## 4. Package

```bash
npm run pack
npm run dist
```

`npm run pack` creates an unsigned directory build under `dist/`. `npm run dist`
creates platform distributables. Both rebuild the runtime first.

The desktop package includes:

- `runtime/dist`
- `runtime/skills`
- `runtime/plugins`
- `runtime/backend`
- `runtime/web`
- brand assets, licenses, third-party notices, and SBOM

Regenerate `licenses/THIRD_PARTY_NOTICES.md` and `licenses/SBOM.spdx.json` with
`npm run licenses` whenever dependencies change.

## 5. Publish

Tag `vx.y.z-n`, attach the `dist/` artifacts, and publish the GitHub release with
the changelog section as release notes. Source users install with `npm ci`,
build with `npm run build`, and configure their own Ariadne checkout and model
provider.
