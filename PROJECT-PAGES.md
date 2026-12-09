# Dedicated research pages

The December 9 combined exhibit at `index.html#evidence` remains unchanged and remains the existing PhD application link. This additive review branch introduces:
- `projects.html`: research directory
- `routing.html`: standalone routing/fairness exhibit, preserving original interactive sections 01–07, both P159 matrices and the companion snapshot link
- `quantum-kernel.html`: standalone fixed-route kernel study and distinct analytic replay, preserving the existing controls and hash-verified public data

All three pages are generated from the existing public article by `node tools/build-project-pages.mjs`. The original article remains the shared source for the existing scientific section markup; regenerate after author-approved changes. Run `node tools/build-project-pages.mjs --check` for deterministic page parity. The additional hero text uses only values and scope already published in RESEARCH-SOURCES.md. Existing source files, data exports, CSS, portal snapshot and scientific modules remain unchanged. The shared added stylesheet is project-page-scoped.

## Acceptance before publication

1. Compare branch to the source revision 104c4a9fe522766510de6f1102dc557b344e7329 (Dec 9). Keep index.html and existing data/renderers byte-identical.
2. Run the page generation check and existing research, poster, latest and mediation verifiers.
3. Serve the candidate through the normal static preview. Test project directory links, desktop/tablet/mobile, keyboard focus, all four P165 tabs, P159 expand/matrices, M1–M3 controls, both M4 studies, recorded native frame controls, kernel coverage/noise/metric/seed, K3 noise/hop/draw, URL persistence and data download hashes.
4. Review new pages and navigate between them without sign-in. Preserve the original public #evidence link. Do not deploy, change Pages settings, or merge until the owner approves and the existing publisher coordinates.

The CSCI739 course repository and advisor-review materials remain private. The kernel page uses only the already-published scientific projection. GA coauthored manuscript and future clinical validation are not included as new public pages: separate contribution/permission boundaries remain. No prospective kernel-assisted routing or service equity outcome is claimed.
