"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { BlockView } from "@/components/legal/legal-document";
import { SUPPORT_EMAIL } from "@/lib/legal/policies";
import type { AuthLang } from "@/lib/auth-copy";
import {
  identifySupportTopic,
  supportArticle,
  supportAssistantCopy,
  supportTopics,
  type SupportTopic,
} from "./assistant-content";
import styles from "./assistant-panel.module.css";

export function SupportAssistantPanel({
  language, management = false, ai = false,
}: {
  language: AuthLang;
  management?: boolean;
  ai?: boolean;
}) {
  const titleId = useId();
  const questionId = useId();
  const hintId = useId();
  const copy = supportAssistantCopy[language];
  const topics = management ? supportTopics.filter(topic => topic !== "work") : supportTopics;
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<SupportTopic | "handoff" | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [working, setWorking] = useState(false);
  const active = useRef(false);

  async function choose(topic: SupportTopic | null) {
    if (active.current) return;
    setCopyStatus("");
    if (!topic) {
      setAnswer("handoff");
      return;
    }
    if (!ai) {
      setAnswer(topic);
      return;
    }
    active.current = true;
    setAnswer(null);
    setWorking(true);
    try {
      const response = await fetch("/api/support/assistant", {
        method: "POST",
        headers: { "content-type": "application/json", "x-nevora-support": "1" },
        body: JSON.stringify({ topic, language }),
        signal: AbortSignal.timeout(7_000),
      });
      const result = response.ok ? await response.json() : null;
      setAnswer(result?.decision === "escalate" ? "handoff" : topic);
    } catch {
      setAnswer(topic);
    } finally {
      active.current = false;
      setWorking(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (question.trim()) void choose(identifySupportTopic(question, topics));
  }

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopyStatus(copy.copied);
    } catch {
      setCopyStatus(SUPPORT_EMAIL);
    }
  }

  return <section className={styles.panel} aria-labelledby={titleId} lang={language}>
    <h2 id={titleId}>{copy.title}</h2>
    <form onSubmit={submit}>
      <label htmlFor={questionId}>{copy.label}</label>
      <input id={questionId} value={question} onChange={event => setQuestion(event.target.value)}
        required pattern={".*\\S.*"} maxLength={300} aria-describedby={hintId} />
      <p id={hintId} className={styles.hint}>{copy.hint}</p>
      <button type="submit" className={styles.primary} disabled={working}>{copy.submit}</button>
    </form>
    <ul className={styles.topics}>
      {topics.map(topic => <li key={topic}>
        <button type="button" disabled={working} onClick={() => void choose(topic)}>{copy.topics[topic]}</button>
      </li>)}
    </ul>
    <div className={styles.answer} role="status" aria-live="polite" aria-atomic="true">
      {working ? <p>{copy.pending}</p> : null}
      {answer === "handoff" ? <p>{copy.handoff}</p> : null}
      {answer && answer !== "handoff" ? <>
        <p className={styles.hint}>{copy.source}</p>
        {supportArticle(answer, language).map((block, index) => <BlockView key={index} block={block} />)}
      </> : null}
    </div>
    {answer ? <div className={styles.contact}>
      <a href={`mailto:${SUPPORT_EMAIL}`}>{copy.contact}</a>
      <button type="button" onClick={() => void copyEmail()}>
        <span aria-live="polite">{copyStatus === copy.copied ? copy.copied : copy.copyEmail}</span>
      </button>
      <p role="status">{copyStatus === SUPPORT_EMAIL ? copyStatus : ""}</p>
    </div> : null}
  </section>;
}
