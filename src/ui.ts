import * as p from '@clack/prompts';
import pc from 'picocolors';
import type { DraftSession } from './agent/copywriter';
import type { RunResult } from './pipeline';
import type { Reporter } from './types';

export function clackReporter(): Reporter {
  return {
    stage(label) {
      const s = p.spinner();
      s.start(label);
      return {
        update: (msg) => s.message(`${label}  ${pc.dim(msg)}`),
        done: (msg) => s.stop(`${label}  ${pc.green(msg)}`),
      };
    },
    note: (msg) => p.log.info(msg),
  };
}

export function consoleReporter(): Reporter {
  return {
    stage(label) {
      console.log(label);
      return {
        update: (msg) => console.log('  ' + msg),
        done: (msg) => console.log('  ' + msg),
      };
    },
    note: (msg) => console.log(msg),
  };
}

export function summaryView(result: RunResult): string {
  const lines = result.drafts.map((d) => {
    const c = d.contact;
    return `${pc.bold(c.fullName)}  ${pc.dim(c.title || 'unknown role')}\n` +
      `  ${c.email}  ${pc.dim('at ' + c.companyDomain)}\n` +
      `  ${pc.cyan(d.draft.subject)}`;
  });
  const header =
    `${result.companies.length} companies, ` +
    `${result.drafts.length} contacts with copy ready`;
  return [header, '', ...lines].join('\n');
}

export function draftView(d: DraftSession): string {
  const c = d.contact;
  return (
    `${pc.bold(c.fullName)} <${c.email}>\n` +
    `${pc.dim(c.title || 'unknown role')} at ${c.companyDomain}\n\n` +
    `${pc.cyan('Subject:')} ${d.draft.subject}\n\n` +
    d.draft.body
  );
}
