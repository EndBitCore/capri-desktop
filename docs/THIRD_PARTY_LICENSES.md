# Third-party license inventory

This inventory records declarations in the current repository. Each dependency and asset retains its own terms. A missing license is not permission to redistribute.

## Project code

[LICENSE](../LICENSE) declares PolyForm Noncommercial 1.0.0, with a retained MIT notice for earlier code through 0.4.3. The Required Notice names mochiiwuff. Preserve applicable notices for retained code. The notice alone does not establish ownership of every current file.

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
| Cyberpunk.ttf | License unverified. Obtain the font origin and license before distribution. |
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
