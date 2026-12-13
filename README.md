<p align="right"><sub><a href="./README.fr.md">Lire en français</a></sub></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/banner-dark.svg">
  <img src="./docs/assets/banner-light.svg" alt="Cloakly: a Chrome extension that pseudonymises your personal data before it reaches ChatGPT, Claude, Gemini or Le Chat. Everything runs in your browser." width="100%">
</picture>

<p align="center">
  <a href="https://github.com/Ngoda-Boece/cloakly/actions/workflows/ci.yml"><img src="https://github.com/Ngoda-Boece/cloakly/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/Chrome-Manifest_V3-4285f4" alt="Chrome Manifest V3">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="Apache-2.0"></a>
</p>

**Cloakly is a Chrome extension that finds and pseudonymises your confidential data before you send it to an AI assistant** (ChatGPT, Claude, Gemini, Le Chat). Names, e-mails, IBANs, card numbers, social security numbers, API keys, passwords and your own confidential terms become markers like `[PERSON_1]`. Everything happens in your browser: deterministic rules, plus two small AI models that run locally. Your messages never leave the tab. Built by [Ngoda Boece](https://ngodaboece.com/en/).

<img src="docs/assets/demo.gif" alt="Cloakly demo on a local simulated chat: the user types a message with a name, an e-mail, an IBAN and a confidential project name, presses Enter; Cloakly shows the 4 detected items and the rewritten message, then sends it with markers [PERSONNE_1], [EMAIL_1], [IBAN_1], [TERME_CONFIDENTIEL_1]." width="100%">

<sub>Recorded on the local demo chat (`npm run dev`, then `/demo/`), rules only. The interface is in French.</sub>

## How it protects you

1. On a supported site, Cloakly intercepts the send (Enter key, send button, form submit).
2. It analyses the message locally, in three layers:
   - **Contextual rules**: e-mails, phones, postal addresses, birth dates, people's names (title, "my name is", family links, "Name:" fields, signatures), IBANs, cards, social security and passport numbers, customer or case numbers, public IPs, internal URLs, API keys, tokens, private keys, passwords, your confidential terms. Each candidate gets a **decision** (mask / keep), a **confidence score** and a **reason**.
   - **AI · NER** (optional, about 135 MB): people, organisations, places. About 0.1 s per message on CPU.
   - **AI · context** (optional, about 760 MB): a small LLM reads long messages and quotes the confidential passages by meaning (an unannounced acquisition, a salary, health, unpublished figures…).
3. If nothing needs masking, the message goes as is. Otherwise a review shows each item, its source, its marker, the task it recognised and the exact message that will be sent.
4. After confirmation, an **independent validation** rereads the result; the input box is rewritten, reread and checked again, then the message is sent. "Message protected" only appears if those checks passed.
5. A "Cloakly · N aliases" button shows the tab's mapping table and **restores the real values** in an AI answer you paste into it.

**Strict mode is on by default.** If analysis fails, if the input box cannot be found, or if the replacement cannot be verified, sending is blocked. Secrets (keys, tokens, passwords) can never be unticked, even outside strict mode.

## Measured, including where it fails

`npm run eval:privacy` measures protection and task preservation on annotated synthetic messages. Rules only, balanced level:

| | Reference set (83 messages) | **Held-out set (26 messages)** |
|---|---:|---:|
| Recall | 100 % | **100 %** |
| Precision | 100 % | **95.5 %** |
| Annotated data sent to the AI | 0 | **0** (secrets: 0) |
| Messages without personal data that got modified | 0 % | **12.5 %** |
| User intent kept | 100 % | 100 % |
| Useful parameters kept | 100 % | 97.6 % |
| Median latency | 2.2 ms | 1.5 ms |

The reference set was used to tune the engine, so its 100 % is optimistic. The **held-out set** was written after tuning and is never used to adjust the engine; it is the fairer number. Both sets were written by the engine's author: they do not prove safety on real messages. The objectives (zero leak, zero secret sent, intent kept) are enforced by `npm test`.

### Why these AI models

`npm run eval:ai` runs candidate models on typical French messages with Cloakly's prompt and parser:

| Message | Qwen2.5-0.5B | Qwen3-0.6B | LFM2-700M | **Gemma-3-1B (chosen)** |
|---|---|---|---|---|
| Unannounced acquisition | missed | whole sentences | missed | the deal and its date |
| Salary + sick leave | partial | ✓ | missed | ✓ |
| TCP/UDP question | false positive | ✓ | answers the question | ✓ |
| Poem about Paris | false positive | ✓ | false positive | ✓ |
| Unpublished revenue + closure | missed | ✓ | partial | ✓ (precise) |
| Napoleon at Waterloo | false positive | ✓ | false positive | ✓ |

Guards against LLM mistakes: an excerpt that is not in the message **word for word** is rejected (small models make things up); an excerpt that covers almost the whole message is rejected; a "risky" verdict without a verifiable excerpt never interrupts the user; AI excerpts never swallow a more reliable rule detection.

## Install (developer mode)

```bash
git clone https://github.com/Ngoda-Boece/cloakly && cd cloakly
npm ci
npm run build
```

In Chrome: `chrome://extensions` → **Developer mode** → **Load unpacked** → the `dist/` folder. Reload the AI sites' tabs that were already open. The AI models are **off by default**; turn them on in the "IA locale" tab of the popup.

| Command | Purpose |
|---|---|
| `npm run dev` | Vite: popup on `/`, simulated chat on `/demo/` |
| `npm test` | 211 Vitest tests: engine, AI logic, settings, interceptor and simulated network behaviour in jsdom, metric objectives |
| `npm run eval:privacy` | protection metrics (`-- --set holdout`, `-- --level maximum`, `-- --engine <dir>`) |
| `npm run eval:ai` | model evaluation (downloads the models) |
| `npm run lint` | Oxlint |

## Architecture

```mermaid
flowchart LR
    subgraph Page["AI site tab"]
      C[Content script<br/>intercepts the send<br/>rules, review, rewrite, check]
    end
    subgraph Ext["Extension"]
      W[Service worker<br/>relay]
      O[Offscreen document<br/>transformers.js + ONNX Runtime<br/>NER WASM · LLM WebGPU/WASM]
    end
    C -- chrome.runtime --> W --> O
    O -- detections --> C
```

- The review and the alias panel live in a **closed Shadow DOM**: the site's own script cannot read the original values or the mapping table.
- The content script is injected at `document_start` and intercepts before session aliases load. No prompt is ever logged.
- Settings and statistics in `chrome.storage.local` (never synced); aliases in `chrome.storage.session` (cleared when the browser closes); models in the browser cache, downloaded once from Hugging Face. Only model files are downloaded, never your messages.
- ONNX Runtime (WASM) ships inside the extension, because Manifest V3 forbids remote code.

## Known limits and residual risks

- **The site sees what you type.** Cloakly rewrites the input just before sending, but the provider's script can read the box while you type (drafts, typing telemetry). Only the intercepted send is protected; dictation, attachments, drag and drop or a site-specific shortcut are not.
- **Re-identification by cross-checking**: what stays visible (city, job, employer, dates, medical context) can be enough to recognise someone. Organisations and places are only found with the NER model.
- **Names**: without NER, a name with no clue passes. A public figure can be masked by mistake ("What role did Marie Curie play?"); that item can be unticked.
- **Secrets**: only known formats and labelled secrets are found; a key with no prefix and no label is not.
- AI sites change their markup often; a broken selector disables interception on that site. Selectors are in [`src/shared/sites.ts`](src/shared/sites.ts).
- The engine and the interface are tuned for French.

## FAQ

**Does Cloakly send my messages anywhere?** No. Analysis runs in the page and in an offscreen document of the extension. The only network traffic is the one-time download of the model files, if you turn the models on.

**Is it on the Chrome Web Store?** Not yet. Install it in developer mode as above.

**Can I get my real data back in the AI's answer?** Yes. Paste the answer into the alias panel and Cloakly puts the original values back, locally.

## License

[Apache-2.0](./LICENSE). The AI models keep their own licences (see their Hugging Face pages). GitHub's "Cite this repository" button uses [`CITATION.cff`](./CITATION.cff).

Built by [Ngoda Boece](https://ngodaboece.com/en/), AI & data student in Paris.
