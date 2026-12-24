<p align="center">
  <img src="extension/icon128.png" width="72" alt="LaTTeX latte art logo">
</p>
<h1 align="center">LaTTeX for Overleaf</h1>
<p align="center">Ask Codex about your LaTeX and review edits in a Chrome side panel.</p>
<p align="center">
  <a href="#installation">Installation</a> ·
  <a href="#usage">Usage</a> ·
  <a href="#privacy-and-permissions">Privacy</a> ·
  <a href="#troubleshooting-and-removal">Troubleshooting</a>
</p>

Select a passage in Overleaf to polish the writing, explain an equation, or check an argument. LaTTeX shows you the exact changes before you apply them. Each collaborator uses their own ChatGPT plan through the local Codex CLI. No API key or shared AI server is required.

<p align="center">
  <img src="docs/screenshots/start.png" width="295" alt="LaTTeX in light mode with a 44-character selection in main.tex and three suggested prompts">
  &nbsp;
  <img src="docs/screenshots/review-dark.png" width="295" alt="LaTTeX in dark mode comparing a grammar correction with the original text before applying it">
</p>

*The screenshots show the panel in a Chromium test with sample text, a sample model list, and a simulated Codex reply.*

## Installation

You need **desktop Chrome 116+**, [Node.js 22+](https://nodejs.org/), and a ChatGPT account with [Codex access](https://developers.openai.com/codex/cli/). Each collaborator installs LaTTeX on their own computer.

### 1. Download LaTTeX

On this repository’s GitHub page, choose **Code → Download ZIP**. Extract the ZIP to a folder you plan to keep. Open a terminal in the folder that contains `README.md`, `extension/`, and `host/`. On Windows, use Command Prompt with Windows installations of Node.js and Codex.

### 2. Connect your Codex account

If you already have the latest Codex CLI, check `codex login status`. If it reports a ChatGPT sign-in, skip straight to the host setup command below. Otherwise, run these commands and choose **Sign in with ChatGPT**.

```sh
npm install -g @openai/codex@latest
codex login
```

LaTTeX declines to send text when the CLI is signed in with an API key. To switch accounts, run `codex logout` and then `codex login`. This affects other tools using the same CLI profile.

Register the local program that connects Chrome to Codex.

```sh
node host/setup.mjs
```

The installer copies the host into your user data directory. You can close the terminal after setup. The repository includes the built extension, so you can skip the development build.

### 3. Load the Chrome extension

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select the **extension** folder containing `manifest.json`. Keep that folder in place.
3. Open or refresh a project on [Overleaf](https://www.overleaf.com/project) and switch to **Code Editor**.
4. Pin **LaTTeX** in Chrome’s extensions menu and click the cup icon. Look for **Codex connected** at the top of the panel.

<details>
<summary>View the connection panel</summary>

Click the status next to the green dot to see the setup commands or check the connection again.

<img src="docs/screenshots/setup.png" width="280" alt="Connect Codex panel showing the setup commands and Check connection button">

</details>

## Usage

**Check the scope before sending.** Select a passage in the Code Editor to work on just that text. With no selection, LaTTeX sends the **entire open file**. The panel displays the file name and character count. It does not automatically include other files or compile logs.

| Mode | Example prompt | What happens |
| --- | --- | --- |
| **Ask** | Explain the symbols in this equation and flag inconsistent notation. | Codex answers without changing the document. |
| **Ask** | Which claims in this paragraph need more evidence? | Codex reviews the reasoning in your selection. |
| **Edit** | Shorten this abstract by 20% while preserving all citations and equations. | LaTTeX shows a revision for you to review. |

1. Choose **Ask** or **Edit**. Type a prompt or choose one of the examples. Press the send arrow or **Ctrl+Enter** (**⌘+Enter** on Mac).
2. In **Edit** mode, switch between **Changes**, **Revised**, and **Original**. Check the math, citations, and LaTeX commands before accepting.
3. Choose **Apply edits** to update Overleaf or **Discard** to leave the file unchanged. Collaborators can see applied changes. Use **Ctrl+Z** or **⌘+Z** in Overleaf to undo.
4. If a coauthor changes the document or you switch files during review, LaTTeX blocks the old edit. Discard it, check the new text, and send a fresh request.

The interface is in English. You can write prompts in other languages. LaTTeX asks Codex to answer in the language of your prompt and preserve the manuscript’s language unless you request a translation.

**Limits and history.** Select one passage at a time. Ask accepts up to 80,000 characters and Edit accepts up to 16,000. **Stop** cancels the local request. Work already processed may count toward your plan. Follow-ups include up to four recent exchanges for the current editor, with each reply capped at 4,000 characters. The panel holds this history in memory. Click **New chat** to clear it.

### Choose a model and reasoning effort

Click **Model** beside the send arrow. Pick a model, choose **Reasoning effort**, and click **Done**. The button now shows your choice. Click it again to change the settings for the next **Ask** or **Edit** request.

<img src="docs/screenshots/models.png" width="295" alt="LaTTeX model menu with GPT-5.5 and Extra high reasoning effort selected">

- **Codex default** leaves both choices to the CLI. To set an effort, select a specific model first. **Default** uses that model’s usual effort.
- LaTTeX reads the visible models and effort levels from your local Codex CLI when the panel connects. Switching models keeps your effort if supported and otherwise resets it to **Default**. Some models have a fixed effort. Access depends on your account.
- Higher effort can take longer and use more of your Codex allowance. LaTTeX saves the model ID and effort in the extension’s local storage for this Chrome profile. **New chat** keeps these preferences. They do not change your terminal settings.

## Privacy and permissions

LaTTeX sends your text and prompt to OpenAI through the local Codex CLI. Check your institution’s and coauthors’ policies before sharing unpublished work. Your plan limits and OpenAI’s data policies apply. The CLI handles authentication. Never paste passwords, API keys, or tokens into the panel.

The extension requests access to overleaf.com and www.overleaf.com. It uses Chrome’s `sidePanel` for the interface, `scripting` for CodeMirror access, and `nativeMessaging` to contact the local host. The host accepts messages only from extension ID `lcpickbkahbfjfbjbnamkgefcnikbfgn` and opens no network port.

The host passes prompts through standard input and runs Codex in an ephemeral, read-only session in a temporary directory. It skips user configuration and disables tools including shell commands, apps, and web search. The host removes temporary output after each request. An interrupted process can leave files behind. CLI diagnostics and service-side records have their own retention policies.

## Troubleshooting and removal

- **Connect Codex** — Check `codex login status`, rerun `node host/setup.mjs`, then click **Check connection**. Rerun setup if your Node.js or Codex executable moves. Use the same OS account and default Codex profile for Chrome and the terminal.
- **Missing models** — Run `npm install -g @openai/codex@latest` (use `npm.cmd` in Windows PowerShell if needed) and rerun `node host/setup.mjs` from the updated folder. Click the connection status and **Check connection** to refresh the list. If the CLI cannot list models, you can still use Codex defaults.
- Verify the extension ID above. If your browser blocks unpacked extensions, contact your administrator. For Chromium, add `--chromium` to the setup and removal commands.
- If the panel cannot find the editor, open **Code Editor** and refresh the project. The [Overleaf CodeMirror extension interface](https://github.com/overleaf/overleaf/blob/e039ad26c5bf5422eb57b89fc7e57c75055e631d/services/web/frontend/js/features/source-editor/extensions/third-party-extensions.ts) is experimental and may change. Visual Editor, self-hosted domains, and project-wide edits are outside this release’s scope.
- The installer copies the native host to LaTTeX in your user data directory. Chrome registrations live in `~/.config/google-chrome/NativeMessagingHosts` on Linux, `~/Library/Application Support/Google/Chrome/NativeMessagingHosts` on macOS, and the current user’s Chrome NativeMessagingHosts registry key on Windows.
- To uninstall, remove LaTTeX in Chrome and run `node host/setup.mjs --remove`. Your Codex installation and login will remain intact.

### Upgrade

**Version 0.3.0 updates both the local host and the Chrome extension.** Keep your existing ChatGPT login.

1. Extract the new ZIP. In the folder containing `host/` and `extension/`, run `node host/setup.mjs` to update the installed host.
2. Copy the contents of the new `extension/` into the folder Chrome already loads. On `chrome://extensions`, click **Reload** on the LaTTeX card. If you moved the extension, use **Load unpacked** and choose the new `extension/` folder.
3. Refresh Overleaf and reopen LaTTeX. Click **Model** next to the send arrow.

If upgrading from 0.1.0, you can remove the previous host by running `node host/setup.mjs --remove` from the 0.1.0 folder. The host name changed in 0.2.0.

## Development

The [standalone Codex client](packages/codex/README.md) includes TypeScript declarations. The [native host](host) handles one request per connection. The [Chrome extension](extension) contains the panel, editor integration, and diff viewer.

The ZIP contains prebuilt icons and a bundled diff library. For development, use the following commands.

```sh
npm ci
npm run build
npm test
npm run test:browser
```

The browser test uses Linux Chromium, real CodeMirror, the native host, simulated Chrome extension APIs, and a mock Codex CLI. Set `CHROMIUM` to override the browser path. On Chromium installations that allow unpacked extensions, run `npm run test:browser -- --extension` to test the extension and service worker. Both tests use a local Overleaf fixture and synthetic text.

The Linux setup has been checked with real Codex CLI login status and model discovery. Live model generation, a live Overleaf session, and installation on macOS and Windows remain unverified.

## License

LaTTeX is an independent project with no affiliation with Overleaf or OpenAI. It is available under the [MIT license](LICENSE). Bundled jsdiff code uses the [BSD 3-Clause license](extension/diff.LICENSE).
