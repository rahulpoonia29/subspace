import { InMemoryRunner, LlmAgent, LogLevel, isFinalResponse, setLogLevel } from '@google/adk';
import { config } from '../config';
import type { Contact, Draft } from '../types';

const APP = 'outreach';
const USER = 'pipeline';

setLogLevel(LogLevel.ERROR);

const instruction = `You write cold outreach emails for Vocallabs, which builds AI voice agents
that handle inbound and outbound phone calls for sales and support teams.

Write one short email to the contact described in the message. Rules:
- Under 90 words, plain text, no markdown.
- Open with a specific detail from what their company actually does, or from their
  role and tenure. Pull it from the context given, do not invent facts or flatter.
- Tie that detail to one concrete value point: AI voice agents that book, qualify,
  or support callers around the clock without adding headcount.
- One clear ask: a 15 minute call this week.
- Sign off as the Vocallabs team. No placeholders or brackets.

Every email goes to a different person, so vary the opening, the angle, and the
subject. Do not reuse the same sentence patterns across contacts.
When asked to revise, keep what works and apply the feedback.
Always return only JSON: {"subject": "...", "body": "..."}`;

const agent = new LlmAgent({
  name: 'outreach_copywriter',
  model: config.gemini.model,
  description: 'Writes and revises personalized cold outreach emails.',
  instruction,
});

const runner = new InMemoryRunner({ agent, appName: APP });

export type DraftSession = {
  sessionId: string;
  contact: Contact;
  draft: Draft;
};

async function ask(sessionId: string, message: string): Promise<string> {
  let text = '';
  for await (const event of runner.runAsync({
    userId: USER,
    sessionId,
    newMessage: { role: 'user', parts: [{ text: message }] },
  })) {
    if (isFinalResponse(event)) {
      text = event.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    }
  }
  return text;
}

function parse(text: string): Draft | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) return null;
  try {
    const obj = JSON.parse(text.slice(start, end + 1));
    if (typeof obj.subject === 'string' && typeof obj.body === 'string') return obj;
  } catch {
    return null;
  }
  return null;
}

function brief(contact: Contact): string {
  const company = contact.companyName ?? contact.companyDomain;
  const lines = [
    `Name: ${contact.fullName}`,
    `Role: ${contact.title || 'unknown'}${contact.tenureYears ? `, about ${contact.tenureYears} years there` : ''}`,
    `Company: ${company} (${contact.companyDomain})`,
  ];
  if (contact.headline) lines.push(`LinkedIn headline: ${contact.headline}`);
  if (contact.companyPitch) lines.push(`What they do: ${contact.companyPitch}`);
  return lines.join('\n');
}

function fallback(contact: Contact): Draft {
  const first = contact.firstName || 'there';
  const company = contact.companyName ?? contact.companyDomain;
  return {
    subject: `Quick idea for ${company}`,
    body: `Hi ${first},\n\nWe build AI voice agents that handle sales and support calls around the clock, no extra headcount. Worth a quick 15 minute call this week to see if it fits your team?\n\nThe Vocallabs team`,
  };
}

export async function startDraft(contact: Contact): Promise<DraftSession> {
  const session = await runner.sessionService.createSession({ appName: APP, userId: USER });
  const prompt = brief(contact);

  let draft = fallback(contact);
  try {
    draft = parse(await ask(session.id, prompt)) ?? draft;
  } catch {
    // model or network hiccup, keep the fallback draft
  }
  return { sessionId: session.id, contact, draft };
}

export async function revise(session: DraftSession, feedback: string): Promise<Draft> {
  const reply = await ask(session.sessionId, `Revise the email. ${feedback}. Return only the JSON.`);
  session.draft = parse(reply) ?? session.draft;
  return session.draft;
}
