import {
  ArrowRight,
  CheckCircle2,
  Github,
  Globe,
  Linkedin,
  Mail,
  Send,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Field, Panel, TextInput, cn } from "./ui";

const WEB3FORMS_ENDPOINT = "https://api.web3forms.com/submit";
const WEB3FORMS_ACCESS_KEY = "46a15206-1458-4d24-9238-de0f0f7f4488";

export const DEVELOPER_CREDENTIALS = {
  name: "Samuel Musa",
  title: "Software Engineer & AI Developer",
  email: "musasamuel147@gmail.com",
  telegram: "https://t.me/GODMODE25",
  telegramHandle: "@GODMODE25",
  github: "https://github.com/GODMODE25",
  githubHandle: "github.com/GODMODE25",
  linkedin: "https://linkedin.com/in/GODMODE26",
  linkedinHandle: "linkedin.com/in/GODMODE26",
  portfolio: "https://samuelmusaportfolio.vercel.app",
  portfolioHost: "samuelmusaportfolio.vercel.app",
  gpgFingerprint: "0x9F4C...B28A",
} as const;

interface TerminalLog {
  text: string;
  type: "info" | "success" | "warning" | "error";
}

interface FormState {
  name: string;
  email: string;
  message: string;
}

const INITIAL_FORM: FormState = { name: "", email: "", message: "" };

function waitMs(ms: number, timers: Set<ReturnType<typeof setTimeout>>): Promise<void> {
  return new Promise((resolve) => {
    const id = setTimeout(() => {
      timers.delete(id);
      resolve();
    }, ms);
    timers.add(id);
  });
}

/**
 * Contact and feedback panel ported from Samuel Musa's portfolio (Web3Forms relay +
 * staged dispatch terminal), styled with OE Chess theme tokens so it adapts to every theme.
 */
export function ContactSection() {
  const [formData, setFormData] = useState<FormState>(INITIAL_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [errorNote, setErrorNote] = useState("");
  const [terminalLogs, setTerminalLogs] = useState<TerminalLog[]>([]);
  const logsContainerRef = useRef<HTMLDivElement>(null);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const timers = timersRef.current;
    return () => {
      mountedRef.current = false;
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (logsContainerRef.current) {
      logsContainerRef.current.scrollTop = logsContainerRef.current.scrollHeight;
    }
  }, [terminalLogs]);

  function clearPendingTimers() {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current.clear();
  }

  function scheduleLog(text: string, type: TerminalLog["type"], delay: number) {
    const id = setTimeout(() => {
      timersRef.current.delete(id);
      if (!mountedRef.current) return;
      setTerminalLogs((prev) => [...prev, { text, type }]);
    }, delay);
    timersRef.current.add(id);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    const name = formData.name.trim();
    const email = formData.email.trim();
    const message = formData.message.trim();
    if (!name || !email || !message) return;

    clearPendingTimers();
    setIsSubmitting(true);
    setErrorNote("");
    setTerminalLogs([]);

    const stagedLogs: Array<{ text: string; type: TerminalLog["type"]; delay: number }> = [
      { text: "[DISPATCH] Initializing mail daemon pipeline...", type: "info", delay: 100 },
      { text: `[DISPATCH] Handshaking from guest: ${name} <${email}>`, type: "info", delay: 500 },
      {
        text: `[DISPATCH] Resolving destination ${DEVELOPER_CREDENTIALS.email}... [OK]`,
        type: "success",
        delay: 1200,
      },
      {
        text: "[DISPATCH] Packaging packet structures with GPG-256 envelope...",
        type: "info",
        delay: 1800,
      },
      {
        text: `[DISPATCH] Payload envelope compiled successfully (size: ${message.length + 80} bytes).`,
        type: "success",
        delay: 2400,
      },
      { text: "[DISPATCH] Transmitting payload to secure endpoint...", type: "info", delay: 3000 },
    ];

    stagedLogs.forEach((entry) => scheduleLog(entry.text, entry.type, entry.delay));

    const requestPromise = fetch(WEB3FORMS_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        access_key: WEB3FORMS_ACCESS_KEY,
        subject: `OE Chess Feedback from ${name}`,
        from_name: "OE Chess",
        name,
        email,
        message,
      }),
    }).then(async (response) => {
      const data = (await response.json()) as { success?: boolean; message?: string };
      return { ok: response.ok && Boolean(data.success), message: data.message };
    });

    let outcome: { ok: boolean; message?: string };
    try {
      const [, result] = await Promise.all([waitMs(3600, timersRef.current), requestPromise]);
      outcome = result;
    } catch {
      await waitMs(3600, timersRef.current);
      outcome = { ok: false, message: "Network failure during transmission." };
    }

    if (!mountedRef.current) return;

    if (outcome.ok) {
      setTerminalLogs((prev) => [
        ...prev,
        { text: "[DISPATCH] Server response: 250 Message queued and delivered.", type: "success" },
      ]);
      await waitMs(1200, timersRef.current);
      if (!mountedRef.current) return;
      setIsSubmitting(false);
      setIsSent(true);
      setFormData(INITIAL_FORM);
    } else {
      const reason = outcome.message || "Unable to reach relay endpoint.";
      setTerminalLogs((prev) => [
        ...prev,
        { text: `[ERROR] Transmission failed: ${reason}`, type: "error" },
      ]);
      await waitMs(2400, timersRef.current);
      if (!mountedRef.current) return;
      setIsSubmitting(false);
      setErrorNote(`Could not send message: ${reason}`);
    }
  }

  function handleReset() {
    clearPendingTimers();
    setIsSent(false);
    setErrorNote("");
    setTerminalLogs([]);
  }

  return (
    <div className="grid items-stretch gap-4 md:grid-cols-12">
      <Panel className="flex flex-col justify-between gap-6 md:col-span-5">
        <div className="space-y-5">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-widest text-brass">
              [COMMUNICATIONS_ROUTER]
            </p>
            <h3 className="mt-1 text-xl">{DEVELOPER_CREDENTIALS.name}</h3>
            <p className="mt-0.5 text-xs text-mist">{DEVELOPER_CREDENTIALS.title}</p>
          </div>

          <div className="space-y-4 font-mono text-xs text-mist">
            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-brass" aria-hidden="true" />
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wider text-mist/80">
                  SECURE_MAIL
                </span>
                <a
                  href={`mailto:${DEVELOPER_CREDENTIALS.email}`}
                  className="break-all text-ivory underline-offset-2 hover:text-brass hover:underline"
                >
                  {DEVELOPER_CREDENTIALS.email}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-brass" aria-hidden="true" />
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wider text-mist/80">
                  TELEGRAM_BRIDGE
                </span>
                <a
                  href={DEVELOPER_CREDENTIALS.telegram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-ivory underline-offset-2 hover:text-brass hover:underline"
                >
                  {DEVELOPER_CREDENTIALS.telegramHandle}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Github className="mt-0.5 h-4 w-4 shrink-0 text-brass" aria-hidden="true" />
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wider text-mist/80">
                  GITHUB_PROFILE
                </span>
                <a
                  href={DEVELOPER_CREDENTIALS.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-ivory underline-offset-2 hover:text-brass hover:underline"
                >
                  {DEVELOPER_CREDENTIALS.githubHandle}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Linkedin className="mt-0.5 h-4 w-4 shrink-0 text-brass" aria-hidden="true" />
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wider text-mist/80">
                  LINKEDIN
                </span>
                <a
                  href={DEVELOPER_CREDENTIALS.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-ivory underline-offset-2 hover:text-brass hover:underline"
                >
                  {DEVELOPER_CREDENTIALS.linkedinHandle}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Globe className="mt-0.5 h-4 w-4 shrink-0 text-brass" aria-hidden="true" />
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wider text-mist/80">
                  PORTFOLIO
                </span>
                <a
                  href={DEVELOPER_CREDENTIALS.portfolio}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-ivory underline-offset-2 hover:text-brass hover:underline"
                >
                  {DEVELOPER_CREDENTIALS.portfolioHost}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brass" aria-hidden="true" />
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wider text-mist/80">
                  GPG_ENVELOPE
                </span>
                <span className="text-ivory">{DEVELOPER_CREDENTIALS.gpgFingerprint}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-1 border-t border-line pt-4 font-mono text-[10px] text-mist">
          <span className="block uppercase tracking-wider">NETWORK SECURITY STATE</span>
          <span className="flex items-center gap-1.5 font-semibold text-ok">
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-ok" />
            END_TO_END ENCRYPTED
          </span>
        </div>
      </Panel>

      <Panel className="flex min-h-[380px] flex-col justify-center md:col-span-7">
        {isSubmitting ? (
          <div
            role="status"
            aria-live="polite"
            className="flex h-full min-h-[340px] flex-col rounded-lg border border-line bg-canvas p-4 font-mono text-xs select-text"
          >
            <div className="mb-3 flex items-center gap-2 border-b border-line pb-2 text-mist select-none">
              <Terminal className="h-4 w-4 animate-pulse text-brass" aria-hidden="true" />
              <span className="text-[10px] uppercase tracking-wider">
                GUEST_MAILER_DAEMON_SHELL
              </span>
            </div>

            <div
              ref={logsContainerRef}
              className="flex-1 space-y-2 overflow-y-auto pr-1"
            >
              {terminalLogs.map((log, idx) => (
                <div
                  key={idx}
                  className={cn(
                    log.type === "success" && "text-ok",
                    log.type === "warning" && "text-brass-2",
                    log.type === "error" && "text-danger",
                    log.type === "info" && "text-brass",
                  )}
                >
                  {log.text}
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-[10px] text-mist select-none">
              <span>TRANSMITTING ENVELOPE...</span>
              <span className="animate-pulse">LOADING</span>
            </div>
          </div>
        ) : isSent ? (
          <div className="flex min-h-[340px] flex-col items-center justify-center p-4 text-center">
            <CheckCircle2 className="mb-3 h-11 w-11 text-ok" aria-hidden="true" />
            <h4 className="font-mono text-base font-semibold uppercase tracking-wider text-ivory">
              Transmission Logged
            </h4>
            <p className="mt-2 max-w-xs text-xs leading-relaxed text-mist">
              The feedback packet was compiled and delivered to {DEVELOPER_CREDENTIALS.name}. Thank
              you for helping improve OE Chess.
            </p>
            <Button
              type="button"
              variant="quiet"
              onClick={handleReset}
              className="mt-5 font-mono text-xs uppercase tracking-wider"
            >
              <span>Send another packet</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <h3 className="text-xl">Send feedback or contact</h3>
              <p className="mt-1 text-xs text-mist">
                Report an opening line issue, suggest a feature, or message the developer directly.
              </p>
            </div>

            {errorNote && (
              <p
                role="alert"
                className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger"
              >
                {errorNote}
              </p>
            )}

            <Field label="Sender Name">
              <TextInput
                type="text"
                name="name"
                required
                placeholder="e.g. John Smith"
                value={formData.name}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                className="font-mono text-xs"
              />
            </Field>

            <Field label="Reply Email">
              <TextInput
                type="email"
                name="email"
                required
                placeholder="e.g. player@example.com"
                value={formData.email}
                onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
                className="font-mono text-xs"
              />
            </Field>

            <Field label="Feedback / Message">
              <textarea
                name="message"
                required
                rows={4}
                placeholder="Share feedback, bug reports, or questions..."
                value={formData.message}
                onChange={(e) => setFormData((prev) => ({ ...prev, message: e.target.value }))}
                className="w-full resize-none rounded-lg border border-line bg-canvas px-3 py-2.5 font-mono text-xs text-ivory outline-none placeholder:text-mist"
              />
            </Field>

            <Button type="submit" disabled={isSubmitting} className="w-full font-mono text-xs uppercase tracking-wider">
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>Send secure dispatch</span>
            </Button>
          </form>
        )}
      </Panel>
    </div>
  );
}
