<div align="center">

<img src="assets/capri/capri-cutout.png" alt="Capri desktop character" width="145">

# CAPRI

**An AI companion for your Windows desktop**

A character with personality, local and cloud AI chat, Windows tools, and a desktop workspace.

**2.0 · Windows 10/11 x64 · Electron · Local models and APIs**

**[Download Capri for Windows (.exe)](https://github.com/EndBitCore/capri-desktop/releases/latest/download/Capri-desktop.exe)**

[Releases](https://github.com/EndBitCore/capri-desktop/releases) · [Download source ZIP](https://github.com/EndBitCore/capri-desktop/archive/refs/heads/main.zip) · [Русский](README.md)

</div>

---

## Meet Capri

Capri moves around your desktop, rests on windows, reacts to interaction, and travels between monitors. Her workspace combines chat, files, notes, tasks, timers, a browser, a mini player, and a visual command editor.

Capri uses her own agent runtime to connect language models with tools. OpenClaw is not required by this project.

<table>
<tr>
<td width="50%"><img src="docs/images/mood.png" alt="Capri mood controls with a pixel visualization"><br><b>Mood and personality</b><br>Blended emotions, memory, conversation styles and editable character settings.</td>
<td width="50%"><img src="docs/images/commands.png" alt="A command graph that launches Notepad and shows a message"><br><b>Visual commands</b><br>Connect triggers and actions into reusable scenarios.</td>
</tr>
</table>

Screenshots show the Russian development interface. Labels and available controls may differ between builds.

## Getting started

1. Download the [main branch ZIP](https://github.com/EndBitCore/capri-desktop/archive/refs/heads/main.zip).
2. Extract the entire archive and run **Start Capri.cmd**.
3. Allow the launcher to prepare dependencies. Initial setup needs an internet connection and may install Node.js and runtime components.
4. Open Capri settings and choose a model provider. Download the local components for the built-in brain, or configure your own service and API key.
5. Open chat with **Ctrl+Alt+Space**.

**Start Capri.vbs** provides a launch without a persistent console. Use the CMD launcher when troubleshooting.

The desktop integration targets **Windows 10/11 x64**. Source runs require **Node.js 22.5 or newer**. Model storage, RAM and VRAM requirements depend on the selected model, context size and inference device. Source ZIPs contain source code. Packaged installers and portable ZIPs, when published, appear under [Releases](https://github.com/EndBitCore/capri-desktop/releases).

## Features

| Area | Capabilities |
| --- | --- |
| Companion | Dragging, poses, reactions, window ledges, rest states and multi-monitor transitions |
| Chat | Streaming replies, conversations, attachments and generation settings |
| Windows tools | Files, applications, windows, text input and diagnostics |
| Desktop | Notes, tasks, timers and system widgets |
| Storage | File and link collections, folders, previews and chat attachments |
| Explorer | Real filesystem navigation, search and file operations |
| Browser | Tabs, pages and web media |
| Mini player | Playback, volume, artwork and compact layouts |
| Screen and text | Region capture, image analysis, translation and text correction |
| Commands | Node graphs with hotkeys, phrases and scheduled triggers |
| Personality | Role, character, mood and memory |
| Extensions | Instruction-based skills and additional plugin tools |

Tools depend on model capabilities, installed components and access settings.

## Models and audio

The provider adapter supports the built-in llama.cpp brain, Ollama, LM Studio, llama.cpp/vLLM servers, cloud APIs, custom OpenAI-compatible endpoints and selected installed CLI integrations. CLI integrations require their own installation and account authentication.

Built-in microphone recognition uses **GigaAM v3 through sherpa-onnx for Russian speech**. It needs a separate model download. Selecting English for the interface or replies does not add English speech recognition.

Reply speech output is disabled in the current implementation. Interface and character sound effects are separate.

## Shortcuts

| Default | Action |
| --- | --- |
| Ctrl+Alt+C | Show or hide Capri |
| Ctrl+Alt+Space | Chat |
| Ctrl+Alt+D | Dictation |
| F8 | Stop |
| Ctrl+Alt+B | Storage |
| Ctrl+Space | Quick wheel |
| Ctrl+Shift+S | Region capture |
| Ctrl+T | Window pinning |
| Ctrl+M | Audio toggle |
| Ctrl+N | New conversation |

Bindings are configurable and may conflict with other applications.

## Data and access

Capri runs actions with the current Windows user's permissions. Settings control PC access and confirmations. Full access reduces prompts for routine operations.

Local inference runs on your PC. Cloud providers may receive prompts, images and tool results included in requests. Search, websites and component downloads use the network.

Settings normally live in Electron's user profile. Model components normally live under <code>%LOCALAPPDATA%/Capri</code>. Portable mode puts primary application data in <code>CapriData</code> beside the application, while Chromium sessions may remain in the Windows profile.

API keys use Electron safeStorage when available. The implementation falls back to plaintext storage when encryption is unavailable. Keep profiles and diagnostic files private.

## Development

~~~powershell
npm ci
npm start
~~~

Use **Start Capri.cmd** for the project's Windows dependency bootstrap. Build an installer with **npm run dist** or a portable ZIP with **npm run dist:portable**.

Read the [development guide](docs/DEVELOPMENT.md), [architecture](docs/ARCHITECTURE.md), [user guide in Russian](docs/GUIDE.ru.md) and [contribution guide](CONTRIBUTING.md).

[Component licenses](docs/THIRD_PARTY_LICENSES.md) · [Character gallery](docs/CHARACTER_GALLERY.md)

## Credits and license

**EndBitCore** is the author and maintainer of this edition of Capri Desktop. This edition grew out of [mochiiwuff/capri-desktop](https://github.com/mochiiwuff/capri-desktop), its original project and source of inspiration. The upstream copyright and license notices are preserved in [LICENSE](LICENSE).

Source code uses **PolyForm Noncommercial License 1.0.0**. Character artwork under <code>assets/capri/</code> and <code>docs/</code> is excluded from the code license and belongs to its respective rights holders. See [LICENSE](LICENSE) for the full terms.

Capri and the source frames come from Cyberpunk: Edgerunners. Some poses were redrawn by the Capri Desktop team. The gallery shows exports of these resources.
