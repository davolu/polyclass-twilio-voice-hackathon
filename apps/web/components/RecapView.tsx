"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LECTURE, SAMPLE_CLASS_TITLE, SUMMARIES } from "@polyclass/shared";
import type { ClassRecap, LanguageCode } from "@polyclass/shared";
import { LanguageChips } from "./LanguageChips";
import { useDesk } from "@/lib/use-desk";

export function RecapView({ code }: { code: string }) {
  const desk = useDesk();
  const [language, setLanguage] = useState<LanguageCode>("en");
  const [remote, setRemote] = useState<ClassRecap | null>(null);

  useEffect(() => {
    if (code === "DEMO" || (desk.recap && desk.recap.code === code)) return;
    void fetch(`/api/recap/${code}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { recap?: ClassRecap } | null) => {
        if (body?.recap) setRemote(body.recap);
      })
      .catch(() => undefined);
  }, [code, desk.recap]);

  const recap = desk.recap?.code === code ? desk.recap : remote ?? (code === "DEMO" ? demoRecap() : null);

  if (!desk.ready && !recap) {
    return (
      <section className="hero">
        <h1>Loading the recap…</h1>
      </section>
    );
  }

  if (!recap) {
    return (
      <section className="hero">
        <h1>No recap for {code} yet.</h1>
        <p className="lede">End the class in the studio, or open the sample.</p>
        <div className="stack">
          <Link className="btn btn-primary" href="/">
            Studio
          </Link>
          <Link className="btn btn-tonal" href="/recap/DEMO">
            Sample recap
          </Link>
        </div>
      </section>
    );
  }

  const summary = recap.summaries[language] ?? recap.summaries.en ?? "";

  return (
    <>
      <p className="eyebrow">RECAP · {recap.code}</p>
      <h1>{recap.title}</h1>
      <p className="lede">
        {recap.lineCount} {recap.lineCount === 1 ? "line" : "lines"}
        {recap.endedAt ? ` · ended ${formatWhen(recap.endedAt)}` : ""}. Read it in your language, or
        check the text we queued.
      </p>
      <LanguageChips value={language} onChange={setLanguage} />
      <section className="card" style={{ marginTop: 18 }}>
        <h2>Summary</h2>
        <p className="spoken" style={{ fontSize: "1.45rem" }}>
          {summary}
        </p>
      </section>
      <div className="grid" style={{ marginTop: 18 }}>
        <section className="card">
          <h2>Transcript</h2>
          <div className="transcript">
            {recap.lines.map((line) => (
              <article key={line.id} className="line">
                <p className="en">{language === "en" ? line.source : (line.translations[language] ?? line.source)}</p>
                {language !== "en" ? <p className="caption">{line.source}</p> : null}
              </article>
            ))}
          </div>
        </section>
        <section className="card">
          <h2>Texts</h2>
          {recap.sms.length === 0 ? <p>No phone numbers were saved for this class.</p> : null}
          {recap.sms.map((item) => (
            <article key={`${item.to}-${item.language}`} className="question">
              <p className="english">{item.to}</p>
              <p className="original">
                {item.language.toUpperCase()} · {item.status === "mocked" ? "Ready to send when Twilio Messaging is configured" : item.status}
                {item.error ? ` · ${item.error}` : ""}
              </p>
            </article>
          ))}
          {recap.questions.length > 0 ? <h2 style={{ marginTop: 18 }}>Questions</h2> : null}
          {recap.questions.map((question) => (
            <article key={question.id} className="question">
              <p className="english">{question.english}</p>
              <p className="original">{question.original}</p>
            </article>
          ))}
        </section>
      </div>
    </>
  );
}

function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
}

function demoRecap(): ClassRecap {
  return {
    code: "DEMO",
    title: SAMPLE_CLASS_TITLE,
    startedAt: "2026-12-03T17:00:00.000Z",
    endedAt: "2026-12-03T17:20:00.000Z",
    lineCount: LECTURE.length,
    summaries: { ...SUMMARIES },
    lines: LECTURE.map((line, index) => ({
      id: `demo-${index}`,
      source: line.en,
      translations: line,
      at: Date.parse("2026-12-03T17:00:00.000Z"),
    })),
    questions: [],
    sms: [{ to: "+15555550100", language: "fr", status: "mocked" }],
  };
}
