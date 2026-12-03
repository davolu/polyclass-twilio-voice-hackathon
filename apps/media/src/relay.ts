import { languageFromDialInput } from "@polyclass/shared";
import type { LanguageCode } from "@polyclass/shared";
import { languageByCode } from "@polyclass/shared";

export type RelayMessage = {
  type?: string;
  digit?: string;
  voicePrompt?: string;
  last?: boolean;
};

export type RelayDecision = {
  say?: string;
  handoff?: {
    role: "teacher" | "student";
    language?: LanguageCode;
    classCode: string | null;
  };
};

export function decideRelay(
  message: RelayMessage,
  context: { classCode: string | null },
): RelayDecision | null {
  if (message.type === "dtmf" && message.digit) {
    return decisionFor(languageFromDialInput({ digit: message.digit }), context);
  }
  if (message.type === "prompt" && message.last && message.voicePrompt) {
    return decisionFor(languageFromDialInput({ speech: message.voicePrompt }), context);
  }
  return null;
}

function decisionFor(
  choice: ReturnType<typeof languageFromDialInput>,
  context: { classCode: string | null },
): RelayDecision | null {
  if (!choice) {
    return {
      say: "Sorry, I missed that. Press 1 for French, 2 for Spanish, 3 for Yoruba, 4 for Hausa, 5 for Swahili, 6 for English, or 9 if you are the teacher.",
    };
  }
  if (choice.role === "teacher") {
    return {
      say: "You are connected as the teacher. Speak when you are ready.",
      handoff: { role: "teacher", classCode: context.classCode },
    };
  }
  if (!context.classCode) {
    return {
      say: "There isn't a live class yet. Ask the teacher to press Start in the studio, then call again.",
    };
  }
  const language = languageByCode(choice.language);
  return {
    say: `Joining the class in ${language.name}.`,
    handoff: { role: "student", language: choice.language, classCode: context.classCode },
  };
}

export function relayFrames(decision: RelayDecision): string[] {
  const frames: string[] = [];
  if (decision.say) {
    frames.push(JSON.stringify({ type: "text", token: decision.say, last: true }));
  }
  if (decision.handoff) {
    frames.push(
      JSON.stringify({
        type: "end",
        handoffData: JSON.stringify(decision.handoff),
      }),
    );
  }
  return frames;
}
