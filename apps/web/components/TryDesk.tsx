"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { PUBLIC_PHONE } from "@/lib/room";

export function TryDesk() {
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const number = PUBLIC_PHONE || "Set TWILIO_NUMBER";

  async function call(event: FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/call-me", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: phone }),
    });
    const data = (await response.json()) as { error?: string; mock?: boolean };
    if (!response.ok) {
      setNote(data.error ?? "Could not place the call.");
      return;
    }
    setNote(
      data.mock
        ? "Mock mode did not dial out. Add Twilio keys and a public media server, then this button places a real call into Conversation Relay."
        : "Your phone should ring. Press a language, then stay on the line for the lesson.",
    );
  }

  return (
    <section className="hero" style={{ maxWidth: 820 }}>
      <p className="eyebrow">FOR JUDGES</p>
      <h1>Try the class in under a minute.</h1>
      <p className="lede">
        Polyclass is one live lesson. You can dial in, ask us to call you, or join in the browser and pick a language.
      </p>
      <div className="phone-number" aria-label="Polyclass phone number">
        {number}
      </div>
      <p className="note">Press 1 French, 2 Spanish, 3 Yoruba, 4 Hausa, 5 Swahili, 6 English. Press 9 if you are teaching.</p>
      <ol className="steps">
        <li>
          <b>1</b>
          <span>Open the studio and press Start class. A share link and the dial-in number appear immediately.</span>
        </li>
        <li>
          <b>2</b>
          <span>Call the number, or use Call me. Conversation Relay asks for a language, then Media Streams carries the lesson.</span>
        </li>
        <li>
          <b>3</b>
          <span>Or join in the browser, pick Yoruba or French, and press Ask a question. The teacher sees English.</span>
        </li>
        <li>
          <b>4</b>
          <span>End the class. The recap is on the page, and saved numbers get the same summary by SMS.</span>
        </li>
      </ol>
      <form className="field" onSubmit={(event) => void call(event)}>
        <label>
          <span>Call me</span>
          <input type="tel" required placeholder="+14155552671" value={phone} onChange={(event) => setPhone(event.target.value)} />
        </label>
        <button className="btn btn-primary" type="submit" style={{ marginTop: 12 }}>
          Call this number
        </button>
      </form>
      {note ? <p className="note">{note}</p> : null}
      <div className="stack">
        <Link className="btn btn-tonal" href="/">
          Open the studio
        </Link>
        <Link className="btn btn-tonal" href="/recap/DEMO">
          Sample recap
        </Link>
      </div>
    </section>
  );
}
