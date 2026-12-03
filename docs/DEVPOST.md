# Polyclass — Devpost submission

**One class. Every language.**

Track: Voice AI Agent
Hackathon: Twilio Voice AI Hackathon (https://twilio.devpost.com/)

## Inspiration

A teacher can only speak one language at a time. In a lot of classrooms, that means everyone else is translating in their head, or missing the lesson. Polyclass lets the teacher keep teaching. Each student hears the same sentence, a moment later, in their own language, still in the teacher's voice.

## What it does

- The teacher presses Start and speaks once, from the browser or from a phone.
- Students join with the Twilio Voice JavaScript SDK, or by calling a Twilio number.
- Each student picks French, Spanish, Yoruba, Hausa, Swahili, or English.
- The lesson is transcribed, cut into clauses, translated, and spoken back in a clone of the teacher's voice.
- A student asks a question in their language. The teacher sees it, and hears it, in English.
- When the class ends, the recap is on a page and in an SMS, in the student's language.

English is a passthrough of the teacher's audio. The other languages are synthesized. Eleven v4 Turbo is the default voice model. Yoruba uses Eleven v3 Conversational, because that is the model whose published language list includes Yoruba.

## How we built it

- `apps/web` is Next.js on Vercel: the teacher studio, the join page, and the recap. Material 3, light, with a live waveform.
- `apps/media` is a Node WebSocket server on Railway. Vercel cannot hold the media socket, so the audio path lives here.
- Phone calls start on Twilio Conversation Relay, which greets the caller and takes a language by voice or DTMF. The call is then handed to a bidirectional Media Stream for the lesson.
- Browser calls use a TwiML App and the Voice JavaScript SDK, and land on the same stream.
- Speech to text is ElevenLabs Scribe realtime. Translation and recaps use Anthropic's Messages API (Claude Haiku 4.5, streamed). Gemini and OpenAI-compatible chat completions stay available. Speech synthesis is the ElevenLabs Text to Dialogue WebSocket, one socket per language room, flushed on every clause.
- A mock mode runs the whole UI and the same pipeline interfaces with no API keys, so the project can be opened and judged before secrets are filled in.

## Twilio products

- Conversation Relay, for the dial-in language choice.
- Media Streams, for the lecture in both directions.
- Voice JavaScript SDK and a TwiML App, for browser listeners and the teacher's browser microphone.
- Programmable Messaging, for the recap SMS.
- The outbound Calls API, for the "call me" button on the judge page.

## Challenges

Mouth-to-ear time. Waiting for a full sentence, a full translation, and a full audio file is too slow for a class. The pipeline commits Scribe when a clause is ready and flushes the dialogue socket immediately, instead of waiting for the model's internal buffer.

Yoruba. Eleven v4 Turbo covers the other classroom languages. Yoruba is documented on v3 Conversational, so that room uses a different model id without a different voice.

Two networks. The browser and the phone have to hear the same lesson. Both are just listeners on a language room, so the fan-out does not care how they joined.

## Accomplishments we're proud of

A teacher can keep their own voice in five languages. A student on a basic phone, with no smartphone app, can press 3 and hear Yoruba. The same class produces a recap the student can read on the page or receive as a text.

## What's next

More languages, a saved voice per teacher, and a recording the student can replay. The room model is already one class with many listeners, so those are additions rather than a new architecture.

## Try it

See the judge section in the README, and `docs/DEMO_SCRIPT.md` for the video.
