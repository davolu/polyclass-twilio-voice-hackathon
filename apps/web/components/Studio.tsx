"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { LanguageChips } from "./LanguageChips";
import { Waveform } from "./Waveform";
import { SAMPLE_CLASS_TITLE } from "@polyclass/shared";
import { PUBLIC_PHONE } from "@/lib/room";
import { useDesk } from "@/lib/use-desk";

export function Studio() {
  const desk = useDesk("teacher");
  const [title, setTitle] = useState(SAMPLE_CLASS_TITLE);
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [callTo, setCallTo] = useState("");
  const [callNote, setCallNote] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const joinUrl = desk.code ? `${origin}/join/${desk.code}` : "";

  async function copyLink() {
    if (!joinUrl) return;
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  async function callMe(event: FormEvent) {
    event.preventDefault();
    setCallNote("");
    const response = await fetch("/api/call-me", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: callTo }),
    });
    const data = (await response.json()) as { error?: string; mock?: boolean };
    if (!response.ok) {
      setCallNote(data.error ?? "Could not place the call.");
      return;
    }
    setCallNote(
      data.mock
        ? "Mock mode queued the call on this page. With Twilio keys, this dials the judge and drops them into language selection."
        : "Calling now. Answer, then pick a language.",
    );
  }

  return (
    <>
      <ModeBanner mode={desk.mode} source={desk.source} />
      {desk.error ? <p className="error">{desk.error}</p> : null}
      {desk.phase === "idle" ? (
        <>
        <section className="hero">
          <p className="eyebrow">ONE CLASS · EVERY LANGUAGE</p>
          <h1>Teach once. Every student hears you live, in their own language, in your own voice.</h1>
          <p className="lede">
            You speak once. Students join by link or phone, pick French, Spanish, Yoruba, Hausa, Swahili, or
            English, and hear you translated in real time. They can ask questions in their own language.
          </p>
          <ol className="steps">
            <li>
              <b>1</b>
              <span>Start a class and speak.</span>
            </li>
            <li>
              <b>2</b>
              <span>Students join by link or phone and pick a language.</span>
            </li>
            <li>
              <b>3</b>
              <span>They hear you translated in real time and can ask questions in their language.</span>
            </li>
          </ol>
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              desk.start(title);
            }}
          >
            <label className="title-field">
              <span>Class title</span>
              <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} />
            </label>
            <button className="btn btn-primary btn-large" type="submit">
              Go live
            </button>
          </form>
          <p className="note">Press Go live and start speaking. Listeners hear you in about two seconds.</p>
        </section>
        <TwilioStrip />
        </>
      ) : (
        <>
          <div className="live-row">
            <div>
              <span className={desk.phase === "live" ? "live-pill" : "mode-pill"}>
                {desk.phase === "live" ? <i className="pulse" aria-hidden="true" /> : null}
                {desk.phase === "live" ? "Live" : "Ended"}
              </span>
              <h1 style={{ fontSize: "2rem", marginTop: 10 }}>{desk.title}</h1>
            </div>
            <div className="stack" style={{ marginTop: 0 }}>
              {desk.startedAt ? <Elapsed startedAt={desk.startedAt} stopped={desk.phase !== "live"} /> : null}
              {desk.phase === "live" ? (
                <button className="btn btn-red" type="button" onClick={() => desk.end()}>
                  End class
                </button>
              ) : (
                <Link className="btn btn-primary" href={`/recap/${desk.code}`}>
                  Open recap
                </Link>
              )}
            </div>
          </div>
          <div className="grid">
            <section className="card" aria-live="polite">
              <h2>Teacher transcript</h2>
              <p className="note">Press Go live and start speaking. Listeners hear you in about two seconds.</p>
              <Waveform active={desk.phase === "live"} listenMic={desk.phase === "live" && desk.source === "device"} />
              <p className="partial">{desk.partial || (desk.phase === "live" ? "Listening…" : "Class ended.")}</p>
              <div className="transcript">
                {desk.lines.length === 0 ? <p>Lines appear here as you finish a clause.</p> : null}
                {desk.lines.map((line) => (
                  <article key={line.id} className="line">
                    <p className="en">{line.source}</p>
                  </article>
                ))}
              </div>
            </section>
            <div>
              <section className="card">
                <h2>Invite the room</h2>
                <p>Share the link, or have students dial the Polyclass number and pick a language.</p>
                {joinUrl ? (
                  <div className="share-link">
                    <code style={{ flex: 1 }}>{joinUrl}</code>
                    <button className="btn btn-tonal" type="button" onClick={() => void copyLink()}>
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                ) : null}
                <div className="phone-number">{desk.phoneNumber || "Your Twilio number"}</div>
                <p className="note">
                  {desk.phoneNumber
                    ? "Voice webhook on this number points at the media server."
                    : "Set TWILIO_NUMBER to show the live dial-in here."}
                </p>
                <form className="field" onSubmit={(event) => void callMe(event)}>
                  <label>
                    <span>Call a judge</span>
                    <input
                      type="tel"
                      inputMode="tel"
                      placeholder="+14155552671"
                      value={callTo}
                      onChange={(event) => setCallTo(event.target.value)}
                      aria-label="Phone number to call"
                    />
                  </label>
                  <button className="btn btn-green" type="submit" style={{ marginTop: 10 }}>
                    Call me
                  </button>
                  {callNote ? <p className="note">{callNote}</p> : null}
                </form>
              </section>
              <section className="card">
                <h2>Questions</h2>
                <p>Students ask in their language. You see and hear English.</p>
                <div className="transcript">
                  {desk.questions.length === 0 ? <p>No questions yet.</p> : null}
                  {desk.questions.map((question) => (
                    <article key={question.id} className="question">
                      <p className="english">{question.english}</p>
                      <p className="original">
                        {question.language.toUpperCase()} · {question.original}
                      </p>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          </div>
          <section className="card" style={{ marginTop: 18 }}>
            <h2>Listening now</h2>
            <LanguageChips counts={desk.counts} />
          </section>
        </>
      )}
    </>
  );
}

function formatDialIn(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) {
    return `+1 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  return "+1 226 782 0646";
}

function TwilioStrip() {
  const dialIn = formatDialIn(PUBLIC_PHONE);
  const tel = `+${dialIn.replace(/\D/g, "")}`;
  return (
    <section className="twilio-strip" aria-label="Powered by Twilio">
      <h2>Powered by Twilio</h2>
      <ul>
        <li>
          <strong>Twilio Voice</strong>
          <span>
            Phone dial-in <a href={`tel:${tel}`}>{dialIn}</a>
          </span>
        </li>
        <li>
          <strong>Twilio Media Streams</strong>
          <span>Live audio to every listener</span>
        </li>
        <li>
          <strong>Twilio Voice JavaScript SDK</strong>
          <span>Join from the browser</span>
        </li>
        <li>
          <strong>Twilio SMS</strong>
          <span>A recap text in the student's language when class ends</span>
        </li>
      </ul>
    </section>
  );
}

function ModeBanner({ mode, source }: { mode: "mock" | "live"; source: "device" | "media" }) {
  if (mode === "live") {
    return (
      <div className="banner">
        <i className="dot" style={{ background: "#1e8e3e" }} />
        <p>
          <strong>Live.</strong> Teacher audio goes through Twilio Media Streams. Scribe transcribes, the LLM
          translates, and ElevenLabs speaks each language room in your cloned voice.
        </p>
      </div>
    );
  }
  return (
    <div className="banner">
      <i className="dot" />
      <p>
        <strong>Mock mode.</strong>{" "}
        {source === "device"
          ? "This browser is running a sample class, a sample roster, and prepared translations. No Twilio or ElevenLabs calls are made."
          : "The media server is attached in mock mode. Clauses are injected into the real pipeline with mock providers."}
      </p>
    </div>
  );
}

function Elapsed({ startedAt, stopped }: { startedAt: number; stopped: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (stopped) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [stopped]);
  const total = Math.max(0, Math.floor(((stopped ? now : now) - startedAt) / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return (
    <span className="mode-pill" aria-label="Elapsed time">
      {minutes}:{seconds}
    </span>
  );
}
