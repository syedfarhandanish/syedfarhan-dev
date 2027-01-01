'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { projectTypes, validateContact, type ContactErrors, type ContactInput } from '@/lib/contact';
import { site } from '@/content/site';

type State = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'error'; message: string };
type Field = 'name' | 'email' | 'projectType' | 'message';

const topics: Record<(typeof projectTypes)[number], string> = {
  Website: 'a website',
  'Web application': 'a web application',
  'UI implementation': 'turning a design into an interface',
  Collaboration: 'working together',
  'Something else': 'something else',
};
const empty = { name: '', email: '', projectType: 'Website', message: '' };
/** The letter has no subject line, so write one from what it says. */
const complete = (v: typeof empty): ContactInput => ({ ...v, subject: v.name.trim() ? `${v.projectType}: letter from ${v.name.trim()}`.slice(0, 118) : 'A letter from your site' });

/** The contact form, written as a letter you fill in. */
export default function ContactForm() {
  const [values, setValues] = useState(empty);
  const [errors, setErrors] = useState<ContactErrors>({});
  const [checked, setChecked] = useState(false);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const startedAt = useRef(0);
  const honeypot = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const uid = useId();

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  const set = (k: Field, v: string) => {
    const next = { ...values, [k]: v };
    setValues(next);
    if (checked) setErrors(validateContact(complete(next)).errors);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { errors: found } = validateContact(complete(values));
    setErrors(found);
    setChecked(true);
    const first = (['name', 'projectType', 'message', 'email'] as Field[]).find((k) => found[k]);
    if (first) {
      form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setState({ kind: 'sending' });
    try {
      const r = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...complete(values), website: honeypot.current?.value ?? '', startedAt: startedAt.current }),
      });
      const json = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; fields?: ContactErrors };
      if (r.ok && json.ok) {
        setState({ kind: 'sent' });
        setValues(empty);
        setChecked(false);
      } else {
        if (json.fields) setErrors(json.fields);
        setState({ kind: 'error', message: json.error ?? `Your letter didn’t go through (error ${r.status}).` });
      }
    } catch {
      setState({ kind: 'error', message: 'Your letter didn’t go through. Check your connection and send it again.' });
    }
    requestAnimationFrame(() => status.current?.focus());
  };

  const bind = (k: Field) => ({
    name: k,
    value: values[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value),
    'aria-invalid': errors[k] ? true : undefined,
    'aria-describedby': errors[k] ? `${uid}-${k}` : undefined,
  });
  const problems = (['name', 'message', 'email'] as const).filter((k) => errors[k]);

  if (state.kind === 'sent') {
    return (
      <div ref={status} tabIndex={-1} role="status" className="letter letter-sent">
        <div className="envelope" aria-hidden>
          <i />
          <b />
        </div>
        <h3>It’s on its way over the mountains</h3>
        <p>Thank you for writing. {site.availability.detail.split('—').pop()?.trim().replace(/^I/, 'I’ll')}</p>
        <button type="button" className="text-link" onClick={() => setState({ kind: 'idle' })}>
          Write another
        </button>
      </div>
    );
  }

  return (
    <form ref={form} onSubmit={submit} noValidate className="letter">
      <p>Dear Farhan,</p>
      <p>
        I’m{' '}
        <label>
          <span className="sr-only">Your name</span>
          <input {...bind('name')} autoComplete="name" required placeholder="your name" size={Math.max(9, values.name.length + 1)} />
        </label>{' '}
        and I’d like to talk about{' '}
        <label>
          <span className="sr-only">What it’s about</span>
          <select {...bind('projectType')}>
            {projectTypes.map((t) => (
              <option key={t} value={t}>
                {topics[t]}
              </option>
            ))}
          </select>
        </label>
        .
      </p>
      <label className="letter-message">
        <span className="sr-only">Your message</span>
        <textarea {...bind('message')} rows={4} required maxLength={4000} placeholder="Here’s the problem I’m trying to solve…" />
      </label>
      <p>
        You can reach me at{' '}
        <label>
          <span className="sr-only">Your email</span>
          <input {...bind('email')} type="email" inputMode="email" autoComplete="email" required placeholder="you@email.com" size={Math.max(15, values.email.length + 1)} />
        </label>
        .
      </p>

      {/* Honeypot, hidden from people and assistive tech */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`${uid}-website`}>Website</label>
        <input ref={honeypot} id={`${uid}-website`} name="website" tabIndex={-1} autoComplete="off" />
      </div>

      <div ref={status} tabIndex={-1} role="alert" className="letter-errors">
        {problems.map((k) => (
          <p key={k} id={`${uid}-${k}`}>
            {errors[k]}
          </p>
        ))}
        {state.kind === 'error' && (
          <p>
            {state.message} You can also email <a href={`mailto:${site.email}`}>{site.email}</a>.
          </p>
        )}
      </div>

      <button type="submit" disabled={state.kind === 'sending'} className="btn letter-send">
        {state.kind === 'sending' ? (
          <>
            Sending <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          </>
        ) : (
          <>
            Send letter <Send className="h-4 w-4" aria-hidden />
          </>
        )}
      </button>
    </form>
  );
}
