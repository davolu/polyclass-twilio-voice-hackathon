"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { languageByCode, sampleQuestion } from "@polyclass/shared";
import type { LanguageCode } from "@polyclass/shared";
import { LanguageChips } from "./LanguageChips";
import { Waveform } from "./Waveform";
import { releaseLocal } from "@/lib/room";
import { browserCanSpeak, speakLine } from "@/lib/speech";
import { useDesk } from "@/lib/use-desk";
import { connectBrowserCall } from "@/lib/voice";

export function JoinRoom({ code }: { code?: string }) {
  const desk = useDesk();
  const [typedCode, setTypedCode] = useState(code ?? "");
  const [language, setLanguage] = useState<LanguageCode | null>(null);
  const [phone, setPhone] = useState("");
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState("");
  const [asked, setAsked] = useState("");

  const target = (code ?? typedCode).trim().toUpperCase();
  const matches = Boolean(desk.code && target && desk.code === target && desk.phase === "live");
  const chosen = language ? languageByCode(language) : null;
  const latest = desk.lines.at(-1);
  const spoken = chosen
    ? language === "en"
      ? latest?.source
      : latest?.translations[language ?? "en"]
    : undefined;

  useEffect(() => {
    if (!language || !matches) return;
    desk.listen(language, phone || undefined);
    let cancelled = false;
    if (desk.mode === "live" && desk.source !== "media" && desk.code) {
      void connectBrowserCall({
        role: "student",
        classCode: desk.code,
        language,
      }).then((result) => {
        if (cancelled) return;
        if (result === "connected") setVoiceNote("Connected with the Twilio Voice SDK.");
        if (result === "failed") setVoiceNote("The browser call did not connect. Captions are still live.");
        if (result === "mock") setVoiceNote("Browser audio is local until a Twilio Voice token is configured.");
      });
    }
    return () => {
      cancelled = true;
      if (desk.source === "device") releaseLocal();
    };
    // desk.listen is recreated each render; the room only needs to know the language and code.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, matches, desk.code, desk.mode, desk.source]);

  useEffect(() => {
    if (!latest || !chosen || !spoken || desk.mode === "live") return;
    speakLine(latest.id, spoken, chosen.bcp47);
  }, [latest, chosen, spoken, desk.mode]);

  async function ask() {
    if (!language) return;
    setListening(true);
    await new Promise((resolve) => window.setTimeout(resolve, 650));
    const text = draft.trim() || sampleQuestion(language).original;
    desk.ask(language, text);
    setAsked(text);
    setDraft("");
    setListening(false);
  }

  if (!code) {
    return (
      <section className="hero">
        <p className="eyebrow">JOIN A CLASS</p>
        <h1>Enter the class code.</h1>
        <p className="lede">The teacher’s link looks like /join/AB12. You can also open a sample room after they press Start.</p>
        <form className="stack" action={`/join/${typedCode.trim().toUpperCase() || "DEMO"}`}>
          <label className="title-field">
            <span>Code</span>
            <input value={typedCode} onChange={(event) => setTypedCode(event.target.value.toUpperCase())} maxLength={8} />
          </label>
          <button className="btn btn-primary btn-large" type="submit">
            Continue
          </button>
        </form>
      </section>
    );
  }

  if (!desk.ready) {
    return (
      <section className="hero">
        <h1>Opening the classroom…</h1>
      </section>
    );
  }

  if (!matches) {
    return (
      <section className="hero">
        <p className="eyebrow">CLASS {target}</p>
        <h1>This class is not live yet.</h1>
        <p className="lede">
          Ask the teacher to press Go live, then refresh. You can also listen to the sample from the studio on this
          device, or open the sample recap.
        </p>
        {desk.error ? <p className="error">{desk.error}</p> : null}
        <div className="stack">
          <Link className="btn btn-primary" href="/">
            Open the studio
          </Link>
          <Link className="btn btn-tonal" href="/recap/DEMO">
            Sample recap
          </Link>
        </div>
      </section>
    );
  }

  if (!chosen || !language) {
    return (
      <section className="hero" style={{ maxWidth: 860 }}>
        <p className="eyebrow">{desk.title}</p>
        <h1>Pick your language to hear the teacher live.</h1>
        <p className="lede">
          English is the teacher’s own audio. Every other language is translated and spoken in the teacher’s voice.
          Or dial {desk.phoneNumber || "the class number"} and choose by voice or keypad.
        </p>
        <LanguageChips value={language} onChange={setLanguage} counts={desk.counts} />
        {desk.error ? <p className="error">{desk.error}</p> : null}
      </section>
    );
  }

  const voiceGap = !browserCanSpeak(chosen.bcp47);

  return (
    <>
      <div className="live-row">
        <div>
          <span className="live-pill">
            <i className="pulse" />
            {chosen.nativeName}
          </span>
          <h1 style={{ fontSize: "2rem", marginTop: 10 }}>{desk.title}</h1>
        </div>
        <button className="btn btn-tonal" type="button" onClick={() => setLanguage(null)}>
          Change language
        </button>
      </div>
      {desk.error ? <p className="error">{desk.error}</p> : null}
      <section className="card">
        <Waveform active />
        <p className="spoken">{spoken || "The lesson will appear here in a moment."}</p>
        {language !== "en" && latest ? <p className="caption">{latest.source}</p> : null}
        {voiceNote ? <p className="note">{voiceNote}</p> : null}
        {desk.mode === "mock" && voiceGap ? (
          <p className="note">
            This browser has no {chosen.name} voice, so mock mode shows the translation. Live mode speaks it with the
            ElevenLabs clone.
          </p>
        ) : null}
        <button
          className={`btn btn-primary ask${listening ? " is-listening" : ""}`}
          type="button"
          aria-pressed={listening}
          onClick={() => void ask()}
        >
          {listening ? "Listening…" : "Ask a question"}
        </button>
        <label className="field">
          <span>Or type it</span>
          <input
            type="text"
            value={draft}
            placeholder={language === "en" ? "Why is honey so sweet?" : "Ask in your language"}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void ask();
              }
            }}
          />
        </label>
        {asked ? <p className="note">Sent to the teacher.</p> : null}
        <form
          className="field"
          onSubmit={(event) => {
            event.preventDefault();
            const ok = desk.savePhone(language, phone);
            setVoiceNote(ok ? "We’ll text the recap to that number when class ends." : "Use a full number, like +14155552671.");
          }}
        >
          <label>
            <span>Text me the recap</span>
            <input type="tel" value={phone} placeholder="+14155552671" onChange={(event) => setPhone(event.target.value)} />
          </label>
          <button className="btn btn-tonal" type="submit" style={{ marginTop: 10 }}>
            Save number
          </button>
        </form>
      </section>
    </>
  );
}
