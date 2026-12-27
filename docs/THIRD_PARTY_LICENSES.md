# Third-party license inventory

This inventory records declarations in the current repository. Each dependency and asset retains its own terms. A missing license is not permission to redistribute.

## Project code

[LICENSE](../LICENSE) declares PolyForm Noncommercial 1.0.0, with a retained MIT notice for earlier code through 0.4.3. The Required Notice names mochiiwuff. Preserve applicable notices for retained code. The notice alone does not establish ownership of every current file.

EndBitCore maintains the current application. The current tree removes the original hook installers, their unused Electron entry point, the hook diagnostic and old image preparation scripts. It also has a revised file-search pipeline and a new generator for lightning geometry. The reminder scheduler and time parsing were revised while retaining multilingual phrases for compatibility.

The code comparison covered matching paths in upstream [v0.4.3](https://github.com/mochiiwuff/capri-desktop/tree/v0.4.3), [v0.4.4](https://github.com/mochiiwuff/capri-desktop/tree/v0.4.4) and [v0.5.2](https://github.com/mochiiwuff/capri-desktop/tree/v0.5.2). Whitespace-normalized line comparison found substantial remaining blocks in the provider setup, animation and effects, panel, dialogue and overlay stylesheet. Some appeared in the MIT-era snapshot and some require further tracing. Retain the notices for the surviving upstream code.

| Current file | Longest matching run vs. v0.4.3 | Longest matching run vs. v0.5.2 |
| --- | ---: | ---: |
| `src/renderer/styles/capri.css` | 47 | 322 |
| `src/renderer/js/fx.js` | 271 | 274 |
| `src/renderer/js/setup.js` | 69 | 116 |
| `src/renderer/js/acting.js` | 53 | 53 |
| `src/renderer/js/capri.js` | 50 | 50 |

These counts describe the audited snapshot before the setup, guide and effects changes. Empty lines, comment lines and short lines were filtered out before comparing. The counts help prioritize the migration. They do not determine the license of an individual line.

The flight texture `assets/capri/poses/spin.webp` is a lossless conversion of a PNG supplied by the maintainer. The cursor strike uses the displacement lightning renderer.

According to the maintainers, the bundled character artwork uses frames from Cyberpunk: Edgerunners and poses redrawn by the Capri Desktop team. The gallery contains exports of those resources. Rights to the underlying character and frames remain separate from the code license. Permission to distribute the frames and adapted poses has not been verified.

## Direct npm dependencies

Versions and SPDX identifiers below come from package-lock.json. Transitive packages retain their own licenses. Review their license files when distributing a build.

| Package | Locked version | Declared license |
| --- | --- | --- |
| @fontsource/chakra-petch | 5.3.0 | OFL-1.1 |
| @fontsource/jetbrains-mono | 5.3.0 | OFL-1.1 |
| electron | 44.9.3 | MIT |
| electron-builder | 26.18.0 | MIT |
| ffmpeg-static | 5.3.0 | GPL-3.0-or-later |
| jsqr | 1.4.0 | Apache-2.0 |
| koffi | 3.4.0 | MIT |
| pdf-parse | 1.1.4 | MIT |
| react | 18.3.1 | MIT |
| react-dom | 18.3.1 | MIT |
| resedit | 1.7.2 | MIT |
| sherpa-onnx-node | 1.13.8 | Apache-2.0 |
| tar | 7.5.22 | BlueOak-1.0.0 |
| unbzip2-stream | 1.4.3 | MIT |

## Fonts and artwork

| Resource | Terms recorded in repository |
| --- | --- |
| Rajdhani Medium and Regular | SIL Open Font License 1.1; [notice](../assets/fonts/OFL-Rajdhani.txt) |
| Share Tech Mono | SIL Open Font License 1.1; [notice](../assets/fonts/OFL-ShareTechMono.txt) |
| Chakra Petch and JetBrains Mono npm packages | OFL-1.1 as declared in the lockfile; retain package notices |
| Chakra Petch | SIL Open Font License 1.1 via Fontsource. Used for the Netrunner wordmark. |
| assets/capri/** | Character artwork excluded from the project code license. Rights and permission must be established per asset. |
| assets/icons/** and assets/radioport-default.svg | Provenance and license unverified. Check each source. |
| docs/images/mood.png and commands.png | User-provided interface screenshots. Underlying character art and UI rights require separate verification. |

## Bundled and downloaded components

The vendored js-yaml copy has a [license](../src/main/vendor-js-yaml/LICENSE). The bundled jsQR source corresponds to the Apache-2.0 npm dependency; verify its retained notice against the upstream version.

Electron, FFmpeg binaries, native libraries and downloaded model weights have separate terms. The ffmpeg-static package declares GPL-3.0-or-later; the actual binary configuration and its distribution obligations must be checked for each release. Model weights require the license of the specific model and revision. Record the exact source, version and license alongside each distributed binary or model.

## Before distribution

1. Preserve all applicable copyright and license notices, including transitive dependencies.
2. Obtain provenance and permission for unverified artwork and fonts, or replace them with material whose terms allow the intended distribution.
3. Review the actual packaged binaries, model licenses and corresponding source obligations.
4. Identify which code is original and which derives from earlier versions before changing the project license or attribution.
