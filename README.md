# Polyclass

One class. Every language.

A teacher speaks once. Students join in the browser or by dialing a phone number, pick a language, and hear the lesson in near real time in that language, in the teacher's own voice. They can ask a question in their language. When class ends, everyone gets a short recap on the page and by text.

Polyclass is built for the [Twilio Voice AI Hackathon](https://twilio.devpost.com/), Track 1 (Voice AI Agent).

## Who it is for

Teachers who cannot stop a lesson to repeat it, and students who should not have to leave their own language to stay in the room. The first languages are French, Spanish, Yoruba, Hausa, and Swahili, plus English as a passthrough of the teacher's audio.

## How Twilio is used

| Piece | What it does |
| --- | --- |
| [Voice JavaScript SDK](https://www.twilio.com/docs/voice/sdks/javascript) | A student or the teacher joins from the browser. The web app mints an access token for a TwiML App. |
| [TwiML App](https://www.twilio.com/docs/voice/twiml) | The browser call requests `/twiml/client`, which connects a bidirectional Media Stream. |
| [Conversation Relay](https://www.twilio.com/docs/voice/conversationrelay) | A phone call is answered, greeted, and asked to pick a language by voice or keypad. This is the eligible Voice AI product for dial-in. |
| [Media Streams](https://www.twilio.com/docs/voice/media-streams) | After the language is chosen, the call is handed to a bidirectional stream. Lecture audio is μ-law 8 kHz in both directions. |
| [Programmable Messaging](https://www.twilio.com/docs/messaging) | When the class ends, each saved number receives the recap in that student's language. |
| Call me | `POST /api/call-me` places an outbound call so a judge does not have to look up the number. |

The browser and the phone land in the same language room. English listeners hear the teacher directly. Every other language is translated, then spoken with an ElevenLabs Instant Voice Clone of the teacher.

## Architecture

The web app is Next.js on Vercel. Vercel cannot hold a long-lived media WebSocket, so the audio pipeline is a Node server on Railway.

```mermaid
flowchart LR
  teacher["Teacher browser or phone"] --> twilio["Twilio Voice"]
  student["Student browser or phone"] --> twilio
  twilio -->|"Conversation Relay: pick a language"| media["Media server on Railway"]
  twilio -->|"Media Streams μ-law"| media
  web["Next.js on Vercel"] -->|"Voice SDK token, captions"| media
  media -->|"Scribe realtime"| el["ElevenLabs"]
  media -->|"clause translation"| llm["Anthropic, or Gemini or OpenAI"]
  media -->|"v4 Turbo, v3 Conversational for Yoruba"| el
  media -->|"fan-out per language room"| student
  media -->|"SMS recap"| student
```

Inside the media server, each clause is cut as soon as the transcript hits sentence punctuation (or runs long), translated only for languages that currently have listeners, and flushed to the Text to Dialogue WebSocket. The target is about 1.5 to 2.5 seconds from the teacher's mouth to the student's ear.

Speech models, checked against the ElevenLabs model list:

- Speech to text: `scribe_v2_realtime` (Scribe realtime). `scribe_v3_live` is the documented successor and can be selected with `ELEVENLABS_STT_MODEL`.
- Speech synthesis: `eleven_v4_turbo` for English, French, Spanish, Hausa, and Swahili. Yoruba is on the Eleven v3 list and not on the published v4 list, so Yoruba uses `eleven_v3_conversational`.
- Translation and recaps: Anthropic Messages API, streaming, model `claude-haiku-4-5` (the alias of the pinned snapshot `claude-haiku-4-5-20251001`). Gemini and any OpenAI-compatible chat API remain available.

## Mock mode

`POLYCLASS_MODE=mock` is the default. The studio, join page, and recap run in the browser with a sample lesson, How Bees Make Honey, and prepared translations. The media server uses the same provider interfaces, backed by mocks, so the pipeline tests run with no keys. Set the mode to `live` only when the variables below are filled in. Live mode exits on startup if a required key is missing. Nothing secret is committed.

## Run it locally

```bash
npm install
cp .env.example .env
cp .env.example apps/web/.env.local
npm run dev
```

Open http://localhost:3000, press **Start class**, then open the join link in another window and pick a language.

The media server, still in mock mode:

```bash
npm run dev:media
```

Health check: http://localhost:8787/health

To drive the UI from that server, set `NEXT_PUBLIC_MEDIA_WS_URL=ws://localhost:8787/ws/ui` in `apps/web/.env.local` and restart Next.js.

```bash
npm test
npm run typecheck
```

## Deploy

### Vercel (web)

1. Import the repo. Set the project **Root Directory** to `apps/web`. Vercel installs the npm workspace from the repository root.
2. Add the web variables from `.env.example`: `NEXT_PUBLIC_POLYCLASS_MODE=live`, `NEXT_PUBLIC_MEDIA_WS_URL` (`wss://<railway-host>/ws/ui`), `NEXT_PUBLIC_TWILIO_NUMBER`, `MEDIA_HTTP_URL` (`https://<railway-host>`), plus `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY`, `TWILIO_API_SECRET`, and `TWIML_APP_SID` so the browser can join with the Voice SDK.
3. Deploy.

### Railway (media)

`railway.toml` at the repo root starts `npm run start -w @polyclass/media` and checks `/health`.

Set `POLYCLASS_MODE=live`, `PUBLIC_BASE_URL` to the Railway `https` origin, `WEB_ORIGIN` to the Vercel origin, and the ElevenLabs, Anthropic, and Twilio secrets from `.env.example`. The process listens on `PORT`. Live mode requires `ANTHROPIC_API_KEY` when Anthropic is selected, `GEMINI_API_KEY` or `LLM_API_KEY` for Gemini, and `OPENAI_API_KEY` or `LLM_API_KEY` for OpenAI.

## Twilio console setup

Do this once, before a live demo.

1. **Conversation Relay onboarding.** Conversation Relay will not connect until the account accepts the Predictive and Generative AI/ML Features Addendum. Follow [Conversation Relay onboarding](https://www.twilio.com/docs/voice/conversationrelay). The menu itself uses Google TTS so you do not have to configure an ElevenLabs voice inside Twilio. The lesson audio is synthesized by this server.
2. **Phone number.** Buy a Voice-capable number. Under Voice configuration, set "A call comes in" to **Webhook**, HTTP **POST**, URL `https://<railway-host>/twiml/inbound`. Put that number in `TWILIO_NUMBER` and `NEXT_PUBLIC_TWILIO_NUMBER`.
3. **TwiML App.** Create a TwiML App. Voice request URL: `https://<railway-host>/twiml/client`, method POST. Copy the App SID into `TWIML_APP_SID`. Browser calls use this app. Phone calls use the number webhook from step 2, because those calls start in Conversation Relay and only then hand off to a Media Stream.
4. **API key.** Create a standard API key. `TWILIO_API_KEY` is the SID, `TWILIO_API_SECRET` is the secret. `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` come from the account dashboard. The auth token is used for SMS, the outbound "call me" trigger, and webhook signature checks. Live mode rejects Twilio webhooks whose signature does not match.
5. **ElevenLabs.** Create an Instant Voice Clone and put its id in `ELEVENLABS_VOICE_ID`. Put the API key in `ELEVENLABS_API_KEY`.
6. **Translator.** Put an Anthropic key in `ANTHROPIC_API_KEY`. That selects Claude (`claude-haiku-4-5`) unless `LLM_PROVIDER` says otherwise. `LLM_PROVIDER=gemini` uses `GEMINI_API_KEY` or `LLM_API_KEY` against `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` and `gemini-2.5-flash`. `LLM_PROVIDER=openai` uses `OPENAI_API_KEY` or `LLM_API_KEY`. `LLM_MODEL` and `LLM_BASE_URL` override the defaults.

Keypad during a phone lesson: `*` starts a question, `#` sends it. Digits during the greeting choose the language: 1 French, 2 Spanish, 3 Yoruba, 4 Hausa, 5 Swahili, 6 English, 9 teacher.

## For judges

The fastest path is on the **For judges** page (`/try`):

- Dial `TWILIO_NUMBER` once the number is live, or press **Call me** and enter your phone. In mock mode the button explains that it will dial for real only after the keys are set.
- Or press **Start class** and open the join link. Choose a language, listen, and ask a question. End the class and open the recap. `/recap/DEMO` is a sample recap that does not need a live class.

A three-minute demo script is in [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md). Submission copy is in [docs/DEVPOST.md](docs/DEVPOST.md).

## License

Apache-2.0. Copyright 2026 David Oluyale.
