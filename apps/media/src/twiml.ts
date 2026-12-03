import type { LanguageCode } from "@polyclass/shared";

export function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const WELCOME =
  "Welcome to Polyclass. One class, every language. Press 1 for French, 2 for Spanish, 3 for Yoruba, 4 for Hausa, 5 for Swahili, or 6 for English. Press 9 if you are the teacher. You can also say the language.";

/**
 * Conversation Relay greets the caller and collects a language.
 * Google speaks the menu so the account does not need an ElevenLabs voice
 * configured inside Twilio. The lecture itself is synthesized later, on the
 * Media Stream, in the teacher's cloned voice.
 *
 * Conversation Relay must be onboarded on the account (Predictive and
 * Generative AI/ML Features Addendum) before this TwiML will connect.
 */
export function inboundTwiml(relayUrl: string, handoffUrl: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect action="${xmlEscape(handoffUrl)}">
    <ConversationRelay
      url="${xmlEscape(relayUrl)}"
      welcomeGreeting="${xmlEscape(WELCOME)}"
      welcomeGreetingInterruptible="any"
      language="en-US"
      ttsProvider="Google"
      voice="en-US-Chirp3-HD-Aoede"
      transcriptionProvider="Deepgram"
      dtmfDetection="true"
      reportInputDuringAgentSpeech="dtmf"
      interruptible="any"
      speechTimeout="1200"
      hints="French,Spanish,Yoruba,Hausa,Swahili,English,teacher,français,español" />
  </Connect>
</Response>`;
}

export function lectureStreamTwiml(input: {
  streamUrl: string;
  role: "teacher" | "student";
  classCode: string;
  language?: LanguageCode;
}): string {
  const parameters = [
    `<Parameter name="role" value="${xmlEscape(input.role)}" />`,
    `<Parameter name="classCode" value="${xmlEscape(input.classCode)}" />`,
  ];
  if (input.language) {
    parameters.push(`<Parameter name="language" value="${xmlEscape(input.language)}" />`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="${xmlEscape(input.streamUrl)}">
      ${parameters.join("\n      ")}
    </Stream>
  </Connect>
</Response>`;
}

export function goodbyeTwiml(message: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say>${xmlEscape(message)}</Say>
  <Hangup />
</Response>`;
}

export function emptyTwiml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response></Response>`;
}
