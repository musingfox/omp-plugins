# omp-plugins

Native [oh-my-pi](https://github.com/can1357/oh-my-pi) plugins. Skills/commands target OMP primitives (`task`, `ask`, `hub`, `checkpoint`).

Each plugin is an OMP package: `package.json` with `"omp": {}`, plus conventional `commands/` and `skills/`. There is no marketplace catalog and no `.claude-plugin/` layout.

`obw` also has a Pi extension for task browsing, persistent binding, work-start recording, and explicit reply sync. The OMP extension has the same commands. Each host has one live acceptance run against a real vault and model, on pi 1.4.0 and OMP 18.13.3. Its OMP skills are not Pi prompts, and cross-host acceptance remains incomplete. See [OBW host support and acceptance](obw/README.md).

Claude Code ports live in [cc-plugins](https://github.com/musingfox/cc-plugins).

Latest upstream comparison: [2026-11-22 sync](docs/sync-2026-11-22.md). Native-host verification: [2026-11-11 sync](docs/sync-2026-11-11.md).

## Install

```bash
omp plugin link --local /path/to/omp-plugins/viz
omp plugin link --local /path/to/omp-plugins/obw
omp plugin link --local /path/to/omp-plugins/spec
omp plugin link --local /path/to/omp-plugins/diagnose
omp plugin link --local /path/to/omp-plugins/deepen
omp plugin link --local /path/to/omp-plugins/adr
omp plugin link --local /path/to/omp-plugins/agent-browser
omp plugin link --local /path/to/omp-plugins/apple-podcasts
omp plugin link --local /path/to/omp-plugins/hook-guard
omp plugin link --local /path/to/omp-plugins/wizard
omp plugin link --local /path/to/omp-plugins/zen-agent
omp plugin link --local /path/to/omp-plugins/search-agent
omp plugin link --local /path/to/omp-plugins/audit
omp plugin link --local /path/to/omp-plugins/method
omp plugin link --local /path/to/omp-plugins/wrap-up
omp plugin link --local /path/to/omp-plugins/omp-quota
omp plugin link --local /path/to/omp-plugins/fizzy
omp plugin link --local /path/to/obsidian-skills   # after adding package.json with "omp": {}
omp plugin list
omp plugin doctor
```

Reload in-session: `/reload-plugins`.

Check drift from upstream: `bash drift.sh` (read-only; set `CC_PLUGINS` if cc-plugins is not next to this checkout). "Behind" means upstream changed the package after its `omp.upstream` anchor, not that the change is unreviewed: the 2026-11-11 sync only advanced anchors of packages it modified.

`obw` depends on kepano's [obsidian-skills](https://github.com/kepano/obsidian-skills) (`obsidian-cli` and related skills). That repo is third-party; native loading is a local `package.json` + `link`.

## Plugins

| Name | Slash commands | Description |
|------|----------------|-------------|
| **viz** | `/viz-inline`, `/viz-render` | chat shapes and browser HTML |
| **obw** | `/issue`, `/obw-bind`, `/obw-unbind`, `/obw-sync`; tools on both hosts: `pm_tick`, `pm_note`, `pm_status`; OMP skills: `/obw-init`, `/obw-jot`, `/obw-pm` | Obsidian tasks, live refresh and card actions; native session binding and explicit writeback |
| **spec** | — | Architecture contracts and domain glossary |
| **diagnose** | `/diagnose-now` | Evidence-only bug diagnosis and main-session handoff |
| **deepen** | — | Architecture survey from user scope or git hotspots |
| **adr** | — | Repository ADR lifecycle and consistency audits |
| **agent-browser** | — | agent-browser, Playwright, and web-test workflows |
| **apple-podcasts** | — | Apple Podcasts episode audio URL resolution |
| **hook-guard** | `/hook-guard` | Guided Git hook setup and commit checks |
| **wizard** | — | Human-operated setup and credential wizards |
| **zen-agent** | — | Visible second Zen browser the user can watch and take over |
| **search-agent** | native MCP tools on OMP and Pi; skill `search-agent` | Search browser with user consent, visible agent-owned tabs, and sensitive-step handover |
| **audit** | — | Docs and milestone-test audits |
| **method** | — | Narrow a question into a contract, then deliver it as one node of a contract tree |
| **wrap-up** | `/wrap-up` | Evidence-based close-out and host-scoped session ratings on OMP and Pi |
| **omp-quota** | `/quota`, `/quota refresh` | Native OMP／Pi quota widget backed by the local OMP CLI |
| **fizzy** | skill `fizzy` | Fizzy CLI workflows; requires a compatible CLI |
| **obsidian** (kepano) | skills `obsidian-cli`, `obsidian-markdown`, `obsidian-bases`, `json-canvas`, `defuddle` | vault I/O syntax for `obw` |

Markdown slash names are filenames; extensions may also register commands. Skill names are skill directory names. OMP does not namespace as `plugin:name`.

## Develop locally

The pre-commit hook checks the staged index: OBW documentation and upstream-only `obw/package.json` metadata changes skip the SDK check; runtime changes run it. Run the focused hook regression suite with `bun test ./.githooks/pre-commit.test.mjs`.

```bash
omp plugin link --local /path/to/omp-plugins/viz
```
