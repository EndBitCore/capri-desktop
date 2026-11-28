[Русский](README.md) · **English**

<table>
  <tr>
    <td width="190" align="center" valign="middle">
      <img src="assets/capri/capri-cutout.png" width="165" alt="Capri on your desktop">
    </td>
    <td valign="middle">
      <h1>Capri</h1>
      <p>
        A Windows desktop companion inspired by <i>Project Capricorn</i> (Cyberpunk: Edgerunners). She hangs out on top of your windows, talks out loud, understands speech through a local microphone, helps with files and everyday PC tasks, and keeps an eye on Claude Code, Codex, and Antigravity while they work.
      </p>
      <p>
        <a href="#on-your-desktop">Desktop life</a> ·
        <a href="#main-window-and-chat">Window & Chat</a> ·
        <a href="#voice-dictation-and-gigaam-v3">Voice & Speech</a> ·
        <a href="#pc-tools-explorer-and-wheel">PC Tools</a> ·
        <a href="#installation-and-launch">Setup</a> ·
        <a href="#shortcuts">Shortcuts</a>
      </p>
    </td>
  </tr>
</table>

---

## What this is

Most AI tools sit locked inside a browser tab or a terminal. The idea here was to have an assistant that lives right on the desktop: reacts to what is happening on your machine, answers in a compact floating box when you need something quick, converts files on the fly, or checks folders without making you switch context.

Out of the box, Capri can run completely offline on your PC. **Gemma 4 E4B** handles reasoning locally via `llama.cpp`, and **GigaAM v3** takes care of local Russian speech recognition so audio never leaves your computer. Whenever you want cloud models instead, you can switch to Ollama, LM Studio, OpenAI-compatible endpoints, or your existing Claude / ChatGPT plan.

---

## On your desktop

Capri stays above regular windows and acts like an actual desktop character rather than a static widget:

- moves around the screen, peeks from monitor edges, and perches on window title bars (riding along when you drag a window);
- reacts to your cursor, high CPU load, battery status, plugged-in USB drives, finished downloads, games, and Windows crashes;
- dozes off when nothing happens for a while, shrinking down to her green visor mask until you move the mouse nearby;
- pops up a compact panel next to herself for replies, quick questions, or file actions when you drop something onto her.

<p align="center">
  <img src="docs/screenshots/overlay.png" width="460" alt="Capri desktop overlay panel">
</p>

Two ways to get her out of the way during calls or games:
1. **Fold Capri (`Ctrl+Alt+C`)** tucks her into a small biochip near the edge of the screen. In settings, you can decide whether she keeps talking while folded or stays quiet.
2. **Hide Capri (button on the Home screen)** removes her completely and unloads heavy speech and LLM models from RAM/VRAM, bringing everything back later without restarting the app.

There are two built-in visual themes: **Capri** (the default neon-crimson geometric interface) and **Night City**. You can also switch between 60 FPS, 30 FPS, or an anime-style 12/24 FPS cadence, adjust her size, or enable reduced motion.

---

## Main window and chat

The main control center has five top-level tabs in the Capri theme (switchable by clicking or pressing `Q` and `E`): **Home**, **Chat**, **Persona**, **Timers**, and **Settings**.

<p align="center">
  <img src="docs/screenshots/home.png" width="760" alt="Capri Home screen">
</p>

You can talk to her either in the **compact floating chat** right next to her on the desktop (`Ctrl+Alt+Space`) or in the **full chat view** inside the main window with persistent conversation threads.

<p align="center">
  <img src="docs/screenshots/chat.png" width="760" alt="Capri Chat window">
</p>

Key chat details:
- **Two modes**: casual **Dialog** mode and a dedicated **Coding** workspace tab.
- **Attachments**: attach images, videos, and documents via `+` or drag-and-drop. She inspects file contents in context without triggering unrelated PC actions unless you explicitly ask for one.
- **Effort levels**: 5 presets right below the input box (`Low`, `Medium`, `High`, `Extra`, `Max`) trading speed for deeper context and reasoning.
- **Web search**: toggle web lookup per conversation via the globe button, with clickable sources listed under the reply.
- **Searchable history**: threads are saved locally and can be filtered by topic.

---

## Voice, dictation, and GigaAM v3

Speech recognition runs locally through `sherpa-onnx` and **GigaAM v3** (tuned for Russian speech with punctuation). Audio stays on your machine, and if the recognizer sits idle for 10 minutes or you hide Capri from the Home screen, the ~650 MB model is unloaded from memory automatically.

The microphone stays **off by default** and never turns on by itself just because you opened a text chat. Three listening modes are available:
- **Chat mic button**: click to record into your message draft with a live waveform and cancel button. Recognized speech is placed in the text field and waits for you to press Enter.
- **Wake word ("Hey Capri" / «Эй, Капри»)**: waits quietly in the background, opens chat on the wake phrase, takes one request, and goes back to standby.
- **Live conversation**: continuous spoken back-and-forth with configurable voice barge-in sensitivity and room-noise gating.

On top of chat voice, global **dictation (`Ctrl+Alt+D`)** types what you say straight into whichever window is currently focused, and **text fix (`Ctrl+Alt+E`)** repairs mistyped keyboard layouts or typos in selected text. Spoken replies support local TTS and optional custom voice reference samples.

---

## PC tools, Explorer, and Wheel

When you ask Capri to do something on your computer, she can launch apps and files, search drives, create or edit text/Word/code files, read and write the clipboard, and inspect the screen when asked. Destructive actions like deleting files always prompt for confirmation first.

The app also bundles three standalone utilities:

### Netrunner Explorer

A built-in file manager featuring fast indexed filename search (Everything-style) plus full-text document indexing, `Space` quick preview, ZIP/7z archive extraction and packing, an installed programs view with clean uninstallation, and a visual disk space map pinned to the bottom.

<p align="center">
  <img src="docs/screenshots/explorer.png" width="760" alt="Capri Netrunner Explorer">
</p>

### File conversion wheel (`Space` + drag)

Hold `Space` and drag one or more files anywhere on screen to bring up a radial conversion wheel:
- **Images**: background removal (PNG), rotation, compression, interactive area crop, grayscale, 50% resize, image merging, SVG vector tracing.
- **Video & audio**: compression, aspect-ratio crops (`16:9`, `9:16`, `1:1`, `4:3`), audio/frame extraction, merging clips, metadata stripping, subtitles.
- **PDF & archives**: merge, split, compress, slides export, or pack folders into `ISO`, `ZIP`, `7z`, and `TAR`.

Powered locally by the bundled `Filee` CLI (when present in `vendor/filee/`) and `ffmpeg`.

<p align="center">
  <img src="docs/screenshots/wheel.png" width="440" alt="File conversion wheel">
</p>

### Built-in Browser and Radioport

A tabbed browser opens right from the top bar with bookmarks and media stream capture. Audio or video playing in a tab can be popped out into **Radioport**, a compact mini-player with an equalizer bar and keyboard controls (`Space` to pause, `Esc` to close).

<p align="center">
  <img src="docs/screenshots/radioport.png" width="460" alt="Radioport mini-player">
</p>

---

## Coding assistant hooks

Capri integrates with **Claude Code**, **OpenAI Codex**, and **Antigravity** through lightweight hooks:

```bash
npm run hooks:install        # Claude Code
npm run hooks:codex:install  # OpenAI Codex
npm run hooks:agy:install    # Antigravity
```

While an agent is working, a live ticker floats above Capri's head showing the current file edit, shell command, or thinking timer. When the terminal pauses for approval or input, she jumps over to point at the window that needs you, and shows a short summary once the run finishes. Hooks can be removed cleanly anytime with `--uninstall` or toggled off in settings.

---

## Persona, memory, and timers

Under **Persona**, you can adjust her mood, conversational style, and editable role/character prompts, or toggle profanity and `18+` topics independently. The same section stores persistent facts she remembers across chats and personal notes.

<p align="center">
  <img src="docs/screenshots/persona.png" width="760" alt="Persona tab: role, style, and memory">
</p>

Under **Timers**, you can set countdowns and reminders manually or by asking Capri in chat. When one fires, she shows an alert card and optionally announces it aloud.

<p align="center">
  <img src="docs/screenshots/timers.png" width="760" alt="Timers and reminders">
</p>

---

## Models and settings

Everything is organized inside **Settings** (either as a sidebar or horizontal categories, switchable in one click). In local mode, the app downloads the `llama.cpp` runtime (Vulkan GPU or CPU fallback), **Gemma 4 E4B**, and **GigaAM v3** directly inside the UI.

<p align="center">
  <img src="docs/screenshots/settings.png" width="760" alt="Capri Settings">
</p>

<details>
<summary>Supported providers and extensions</summary>

- **Local backends**: built-in `llama.cpp` + Gemma 4 E4B (multimodal vision + text), Ollama, LM Studio, local `llama.cpp` / vLLM on port `8080`.
- **Cloud APIs**: OpenAI, Anthropic (Claude API), Google Gemini, DeepSeek, Groq, OpenRouter, Pollinations (keyless), or any custom OpenAI-compatible base URL.
- **Existing subscriptions (Windows)**: route through locally signed-in `Claude Code` or `Codex` without a separate API key.
- **Extensions**: custom skills, plugins, and MCP servers managed under Skills & Plugins.

</details>

---

## Installation and launch

**Requirements**: Windows 10 or Windows 11 (x64). Local Gemma 4 E4B needs roughly 5 GB of disk space (a Vulkan-capable GPU is recommended, with CPU fallback included), and GigaAM v3 speech recognition takes around 230 MB.

### Quick start (no terminal needed)

1. Download or clone this repository (`git clone https://github.com/EndBitCore/capri-desktop.git`).
2. Run **`Start Capri.cmd`**.
   On first launch, it checks for Node.js (installing via `winget` or portable if missing), installs npm dependencies, pulls Electron and `ffmpeg`, and verifies the Visual C++ runtime.
3. After setup, use **`Capri (без окна).vbs`** to launch silently without a console window, or **`Capri (отладка).cmd`** if you want console logs visible.

Brain (`Gemma 4`), speech (`GigaAM v3`), and voice assets are downloaded inside the app on the Home tab or under **Settings -> Brain & LLM**.

### From the terminal (development)

```bash
git clone https://github.com/EndBitCore/capri-desktop.git
cd capri-desktop
npm install
npm start       # or npm run dev
```

<details>
<summary>Packaging, tests, and note on Filee binaries</summary>

- **Build installer / portable zip**: `npm run dist` (Windows NSIS installer) or `npm run dist:portable`.
- **Note on `vendor/filee/`**: the `Filee` converter binaries (~750 MB) are kept out of Git via `.gitignore` to keep the repository lightweight. Without them, the app runs normally and falls back to `ffmpeg` for standard media conversions. If you place `vendor/filee/` locally, the conversion wheel picks up all extra presets automatically.
- **Verification scripts**:
  - `npm run test:voice`: voice draft, wake-word, attachment context, and shortcut tests
  - `npm run test:hooks`: Claude Code, Codex, and Antigravity hook integration tests
  - `npm run test:settings`: settings contract and response-mode tests
  - `npm run test:workspace` and `npm run test:ui`: Electron UI smoke tests

</details>

---

## Shortcuts

Most bindings can be customized under **Settings -> Keys & Downloads**.

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + Alt + C` | Fold Capri into her biochip or restore her |
| `Ctrl + Alt + Space` | Open / close compact desktop chat |
| `Ctrl + Alt + D` | Global voice dictation into the focused window |
| `Ctrl + Alt + E` | Fix keyboard layout or typos in selected text |
| `Ctrl + M` | Mute / unmute voice replies and sound effects |
| `Ctrl + N` | Start a new conversation and open chat |
| `F8` | Stop current reply or PC tool execution |
| `Space + drag` | Open the file conversion wheel for dragged files |
| `Q` / `E` | Cycle tabs in the main window |

---

## Background and AI usage

This repository started from [mochiiwuff/capri-desktop](https://github.com/mochiiwuff/capri-desktop) and has been heavily reworked for daily use: a new custom Capri UI theme, Russian speech recognition switched to `GigaAM v3`, reworked compact chat and microphone behavior, automatic model unloading when hiding Capri, plus fixes across attachments, Explorer, and startup scripts.

To be straightforward about AI involvement: the assistant itself runs on local or cloud language and speech models, and AI coding tools were used alongside manual edits and testing during refactoring, UI styling, and test updates.

Licensed under `PolyForm-Noncommercial-1.0.0` (see [LICENSE](LICENSE)).
