import { Command } from 'commander';
import * as p from '@clack/prompts';
import pc from 'picocolors';
import { brevoReady, config, requireEnv } from './config';
import { cleanDomain } from './domain';
import { buildOutreach } from './pipeline';
import { sendEmail } from './stages/brevo';
import { revise, type DraftSession } from './agent/copywriter';
import { clackReporter, consoleReporter, draftView, summaryView } from './ui';
import { saveDrafts, saveRun } from './report';
import type { RunOptions } from './types';

const program = new Command();
program
  .name('outreach')
  .argument('[domain]', 'seed company domain')
  .option('--dry-run', 'build and save drafts, never send')
  .option('--yes', 'skip the review and approve every draft')
  .option('--limit <n>', 'max lookalike companies', Number)
  .option('--per-domain <n>', 'contacts per company', Number)
  .option('--seniorities <list>', 'comma separated seniority filters', (v) => v.split(','))
  .option('--concurrency <n>', 'parallel API calls', Number)
  .option('--no-cache', 'ignore the local response cache')
  .option('--refresh', 'bypass cache reads but refill it')
  .parse();

const opts = program.opts();
const canPrompt = Boolean(process.stdin.isTTY && process.stdout.isTTY);

function bail<T>(value: T | symbol): T {
  if (p.isCancel(value)) {
    p.cancel('Cancelled.');
    process.exit(0);
  }
  return value as T;
}

async function pickApproved(drafts: DraftSession[]): Promise<DraftSession[]> {
  const mode = bail(
    await p.select({
      message: 'How do you want to handle these?',
      options: [
        { value: 'review', label: 'Review each email', hint: 'send, skip, or ask the agent to revise' },
        { value: 'all', label: 'Send them all' },
        { value: 'none', label: 'Send nothing' },
      ],
    }),
  );

  if (mode === 'all') return drafts;
  if (mode === 'none') return [];

  const approved: DraftSession[] = [];
  for (const draft of drafts) {
    let deciding = true;
    while (deciding) {
      p.note(draftView(draft), 'Draft');
      const action = bail(
        await p.select({
          message: `${draft.contact.fullName}?`,
          options: [
            { value: 'send', label: 'Send it' },
            { value: 'revise', label: 'Revise with feedback' },
            { value: 'subject', label: 'Edit subject' },
            { value: 'skip', label: 'Skip' },
          ],
        }),
      );

      if (action === 'send') {
        approved.push(draft);
        deciding = false;
      } else if (action === 'skip') {
        deciding = false;
      } else if (action === 'subject') {
        draft.draft.subject = bail(
          await p.text({ message: 'New subject', initialValue: draft.draft.subject }),
        );
      } else {
        const feedback = bail(
          await p.text({ message: 'What should the agent change?', placeholder: 'shorter and more casual' }),
        );
        const s = p.spinner();
        s.start('Revising');
        await revise(draft, feedback);
        s.stop('Revised');
      }
    }
  }
  return approved;
}

async function send(domain: string, approved: DraftSession[], result: Awaited<ReturnType<typeof buildOutreach>>) {
  const s = p.spinner();
  s.start('Sending via Brevo');
  const outcomes: Array<{ email?: string; ok: boolean; detail: string }> = [];
  let sent = 0;
  for (const draft of approved) {
    try {
      const id = await sendEmail({
        contact: draft.contact,
        subject: draft.draft.subject,
        body: draft.draft.body,
      });
      sent++;
      outcomes.push({ email: draft.contact.email, ok: true, detail: id });
      s.message(`Sending via Brevo  ${sent}/${approved.length}`);
    } catch (err) {
      outcomes.push({ email: draft.contact.email, ok: false, detail: (err as Error).message });
    }
  }
  s.stop(`Sent ${sent} of ${approved.length}`);

  const runPath = await saveRun(domain, {
    seed: domain,
    companies: result.companies.length,
    contacts: result.contacts.length,
    sent,
    outcomes,
  });
  p.outro(`Done. Log saved to ${pc.underline(runPath)}`);
}

async function main() {
  requireEnv(['OCEAN_API_TOKEN', 'PROSPEO_API_KEY', 'GEMINI_API_KEY']);

  p.intro(pc.bgCyan(pc.black(' outreach pipeline ')));

  let domain = program.args[0];
  if (!domain && canPrompt) {
    domain = bail(await p.text({ message: 'Seed company domain', placeholder: 'paddle.com' }));
  }
  if (!domain) {
    p.cancel('Pass a seed domain, e.g. outreach paddle.com');
    process.exit(1);
  }
  domain = cleanDomain(domain);

  const options: RunOptions = {
    limit: opts.limit ?? config.ocean.limit,
    perDomain: opts.perDomain ?? config.prospeo.perDomain,
    seniorities: opts.seniorities ?? config.prospeo.seniorities,
    concurrency: opts.concurrency ?? config.run.concurrency,
    cache: opts.cache !== false,
    refresh: Boolean(opts.refresh),
  };

  const reporter = canPrompt ? clackReporter() : consoleReporter();
  const result = await buildOutreach(domain, options, reporter);

  if (!result.drafts.length) {
    p.outro('No deliverable contacts found. Nothing to send.');
    return;
  }

  p.note(summaryView(result), 'Drafts');

  if (opts.dryRun) {
    const dir = await saveDrafts(domain, result.drafts);
    p.outro(`Dry run. ${result.drafts.length} drafts saved to ${pc.underline(dir)}, nothing sent.`);
    return;
  }

  let approved = result.drafts;
  if (!opts.yes && canPrompt) {
    approved = await pickApproved(result.drafts);
  }

  if (!approved.length) {
    p.outro('Nothing approved, nothing sent.');
    return;
  }

  if (!brevoReady()) {
    const dir = await saveDrafts(domain, approved);
    p.log.warn('Brevo not configured, so nothing was sent.');
    p.outro(
      `Saved ${approved.length} drafts to ${pc.underline(dir)}. Add your Brevo keys to .env to send these for real.`,
    );
    return;
  }

  if (!opts.yes && canPrompt) {
    const go = bail(await p.confirm({ message: `Send ${approved.length} emails now?` }));
    if (!go) {
      p.outro('Held off. Nothing sent.');
      return;
    }
  }

  await send(domain, approved, result);
}

main().catch((err) => {
  console.error('\nPipeline failed: ' + (err as Error).message);
  process.exit(1);
});
