# Installed Agent Skills — Manifest

Installed for **Antigravity** project-scope discovery at:

```
C:\Users\shive\Desktop\TestApp\.agents\skills\<skill-folder>\SKILL.md
```

Antigravity's default workspace path is `<workspace-root>/.agents/skills/` (it also
supports the legacy `.agent/skills/`). Each skill is a self-contained folder: the
`SKILL.md` manifest plus any `references/`, `scripts/`, `examples/`, `templates/`,
`assets/` or `rules/` it depends on were copied verbatim.

Cloned at the commit shown. No upstream files were edited.

| # | Skill folder | Source repository | Upstream path | Commit | Requested? |
|---|---|---|---|---|---|
| 1 | `react` | https://github.com/danielteles/awesome-agent-skills | `skills/react` | `2b81748` | Yes |
| 2 | `core-typescript` | https://github.com/danielteles/awesome-agent-skills | `skills/core-typescript` | `2b81748` | Yes |
| 3 | `architecture-and-design` | https://github.com/danielteles/awesome-agent-skills | `skills/architecture-and-design` | `2b81748` | Yes |
| 4 | `electron` | https://github.com/full-stack-skills/electron-skills | `skills/electron` | `bc724a9` | Yes |
| 5 | `desktop-storage-electron` | https://github.com/agents-inc/skills | `src/skills/desktop-storage-electron` | `845a1f2` | Yes |
| 6 | `playwright` | https://github.com/oakoss/agent-skills | `skills/playwright` | `85e3a39` | Yes |
| 7 | `vitest-testing` | https://github.com/oakoss/agent-skills | `skills/vitest-testing` | `85e3a39` | Yes |
| 8 | `e2e-testing` | https://github.com/oakoss/agent-skills | `skills/e2e-testing` | `85e3a39` | Yes |
| 9 | `engineering-backend-architect` | https://github.com/PeterHdd/agent-skills | `skills/engineering-backend-architect` | `0c9ba14` | Yes |
| 10 | `engineering-security-engineer` | https://github.com/PeterHdd/agent-skills | `skills/engineering-security-engineer` | `0c9ba14` | Yes |
| 11 | `engineering-frontend-developer` | https://github.com/PeterHdd/agent-skills | `skills/engineering-frontend-developer` | `0c9ba14` | Yes |
| 12 | `react-best-practices` | https://github.com/vercel-labs/agent-skills | `skills/react-best-practices` | `5a37a63` | Yes (explored) |
| 13 | `composition-patterns` | https://github.com/vercel-labs/agent-skills | `skills/composition-patterns` | `5a37a63` | Yes (explored) |
| 14 | `frontend-ui-engineering` | https://github.com/addyosmani/agent-skills | `skills/frontend-ui-engineering` | `e997ac5` | Yes (explored) |
| 15 | `performance-optimization` | https://github.com/addyosmani/agent-skills | `skills/performance-optimization` | `e997ac5` | Yes (explored) |
| 16 | `accessibility-engineering` | https://github.com/addyosmani/agent-skills | `skills/accessibility-engineering` | `e997ac5` | Yes (explored) |
| 17 | `api-and-interface-design` | https://github.com/addyosmani/agent-skills | `skills/api-and-interface-design` | `e997ac5` | Yes (explored) |
| 18 | `web-pwa-offline-first` | https://github.com/agents-inc/skills | `src/skills/web-pwa-offline-first` | `845a1f2` | Supplementary |
| 19 | `web-pwa-service-workers` | https://github.com/agents-inc/skills | `src/skills/web-pwa-service-workers` | `845a1f2` | Supplementary |
| 20 | `web-forms-zod-validation` | https://github.com/agents-inc/skills | `src/skills/web-forms-zod-validation` | `845a1f2` | Supplementary |
| 21 | `web-dataviz-recharts` | https://github.com/agents-inc/skills | `src/skills/web-dataviz-recharts` | `845a1f2` | Supplementary |
| 22 | `desktop-packaging-electron-forge` | https://github.com/agents-inc/skills | `src/skills/desktop-packaging-electron-forge` | `845a1f2` | Supplementary |

"Supplementary" skills were not named individually in the request. They were taken
from an already-approved repository to cover explicit project requirements that the
named set did not cover (PWA/offline, Zod, Recharts, packaging).

## Frontmatter names that differ from folder names

Antigravity uses the frontmatter `name` when present. These are invoked by their
frontmatter names, not their folder names:

| Folder | Frontmatter name |
|---|---|
| `react-best-practices` | `vercel-react-best-practices` |
| `composition-patterns` | `vercel-composition-patterns` |

All other folders match their `name` field.

## Licenses and attribution

| Repository | License |
|---|---|
| danielteles/awesome-agent-skills | CC BY 4.0 (attribution required) |
| full-stack-skills/electron-skills | Apache-2.0 (LICENSE.txt copied inside `electron/`) |
| agents-inc/skills | MIT |
| oakoss/agent-skills | No repository-level LICENSE file; each installed skill declares `license: MIT` in frontmatter |
| PeterHdd/agent-skills | MIT |
| vercel-labs/agent-skills | No repository-level LICENSE file; each installed skill declares `license: MIT` in frontmatter |
| addyosmani/agent-skills | MIT |

Copyright remains with the original authors. Content is unmodified.
