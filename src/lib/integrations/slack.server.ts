/** Posts a plain message to the admin-saved Slack channel. Returns false (never throws) when Slack is not set up. */
import { integrationCredentials } from './store.server';
export async function postToSlack(text: string, channel?: string): Promise<boolean> {
  const c = await integrationCredentials('slack').catch(() => null);
  const token = c?.['bot_token']; const ch = channel ?? c?.['default_channel'];
  if (!token || !ch) return false;
  const res = await fetch('https://slack.com/api/chat.postMessage', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ channel: ch, text: text.slice(0, 3000) }) });
  const body = await res.json().catch(() => ({})) as { ok?: boolean; error?: string };
  if (!body.ok) console.error(`Slack post failed [${res.status}]: ${body.error ?? 'unknown'}`);
  return Boolean(body.ok);
}
