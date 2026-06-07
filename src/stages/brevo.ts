import { config } from '../config';
import { request } from '../http';
import type { Outreach } from '../types';

function toHtml(body: string) {
  return body
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export async function sendEmail(item: Outreach): Promise<string> {
  const res = await request<{ messageId: string }>('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': config.brevo.apiKey },
    body: {
      sender: { name: config.brevo.senderName, email: config.brevo.senderEmail },
      to: [{ email: item.contact.email, name: item.contact.fullName }],
      subject: item.subject,
      htmlContent: toHtml(item.body),
      textContent: item.body,
    },
  });
  return res.messageId;
}
