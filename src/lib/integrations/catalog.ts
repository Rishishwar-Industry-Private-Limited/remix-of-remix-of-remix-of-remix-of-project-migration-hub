/** Browser-safe list of integrations the Admin manages in the Integration Centre. Only services this website really uses are listed. */
export type IntegrationField = { key: string; label: string; secret?: boolean; optional?: boolean; placeholder?: string; options?: { value: string; label: string }[] };
export type IntegrationDef = { provider: 'zoho_invoice' | 'meta_leads' | 'zoho_books' | 'razorpay' | 'zoho_payments' | 'whatsapp_cloud' | 'whatsapp_waha' | 'zoho_mail' | 'meta_social' | 'linkedin_social' | 'slack'; name: string; category: string; description: string; fields: IntegrationField[]; external: string[]; canSync?: boolean };

export const integrationCatalog: IntegrationDef[] = [
  {
    provider: 'slack', name: 'Slack (team alerts)', category: 'Messaging',
    description: 'Posts company alerts (new leads, payments, approvals) into a Slack channel so the team sees them instantly.',
    fields: [
      { key: 'default_channel', label: 'Channel ID or name', placeholder: '#riloyd-alerts' },
      { key: 'bot_token', label: 'Bot User OAuth Token (starts with xoxb-)', secret: true },
    ],
    external: [
      'Open api.slack.com/apps → Create New App → From scratch, pick your workspace.',
      'OAuth & Permissions → add Bot Token Scope chat:write (and chat:write.public to post without inviting), then Install to Workspace and copy the Bot User OAuth Token.',
      'Paste the token and the channel here, then press Test connection.',
    ],
  },
  {
    provider: 'whatsapp_cloud', name: 'WhatsApp Business (Meta, official)', category: 'Messaging',
    description: 'Sends the automatic WhatsApp welcome (name + reference number) from the company number the moment a new form or registration arrives. Replies from customers are free; Meta charges a small fee per template message.',
    fields: [
      { key: 'phone_number_id', label: 'Phone number ID', placeholder: 'Meta for Developers → WhatsApp → API setup' },
      { key: 'template_name', label: 'Approved template name', placeholder: 'registration_welcome' },
      { key: 'template_language', label: 'Template language code', placeholder: 'en' },
      { key: 'access_token', label: 'Permanent access token (System user)', secret: true },
      { key: 'app_secret', label: 'App secret', secret: true },
      { key: 'verify_token', label: 'Webhook verify token (any long text you choose)', secret: true },
    ],
    external: [
      'Create a template in WhatsApp Manager (category Utility) whose body uses {{1}} for the name and {{2}} for the reference number, e.g. "Hello {{1}}, thank you for registering with RILOYD. Your reference number is {{2}}. Our team will contact you soon." Meta approves it within minutes to 48 hours.',
      'For delivery ticks: in Meta for Developers set the WhatsApp webhook URL to <your site>/api/public/whatsapp/webhook with the same verify token and subscribe to "messages".',
    ],
  },
  {
    provider: 'whatsapp_waha', name: 'WhatsApp by QR scan (free, self-hosted)', category: 'Messaging',
    description: 'Free option: run the open-source WAHA server on your own computer/VPS, scan its QR code with the company WhatsApp, and the automatic welcome goes from that number. Used only when the official Meta connection is not set up. Unofficial: send moderately, WhatsApp may block numbers that spam.',
    fields: [
      { key: 'base_url', label: 'WAHA server address', placeholder: 'https://wa.yourdomain.com' },
      { key: 'session', label: 'Session name', placeholder: 'default' },
      { key: 'api_key', label: 'WAHA API key', secret: true },
    ],
    external: ['Install WAHA (waha.devlike.pro) with Docker on any always-on server, open its dashboard, start the session and scan the QR code with the company WhatsApp. Set WHATSAPP_API_KEY in WAHA and paste the same key here.'],
  },
  {
    provider: 'zoho_mail', name: 'Zoho Mail (company email)', category: 'Messaging',
    description: 'Sends the automatic welcome email (name + reference number) from your own-domain Zoho mailbox the moment a new form or registration arrives, and lets staff send emails (payment link, reminder, meeting) from every dashboard.',
    fields: [
      { key: 'data_center', label: 'Zoho data centre', options: [{ value: 'in', label: 'India (zoho.in)' }, { value: 'com', label: 'Global (zoho.com)' }, { value: 'eu', label: 'Europe (zoho.eu)' }] },
      { key: 'from_address', label: 'Send from (your Zoho address)', placeholder: 'info@yourdomain.com' },
      { key: 'account_id', label: 'Zoho Mail account ID (optional — found automatically)', placeholder: 'Leave blank' },
      { key: 'client_id', label: 'Client ID', secret: true },
      { key: 'client_secret', label: 'Client secret', secret: true },
      { key: 'refresh_token', label: 'Refresh token (scopes ZohoMail.messages.CREATE,ZohoMail.accounts.READ)', secret: true },
    ],
    external: [
      'Open api-console.zoho.in (or .com), add a "Self Client", and generate a code with scope ZohoMail.messages.CREATE,ZohoMail.accounts.READ. Exchange it for a refresh token and paste Client ID, Client secret and Refresh token here.',
      'Sign in to that Zoho account with the mailbox you want to send from (e.g. info@yourdomain.com). Your domain\'s SPF/DKIM records in Zoho Mail Admin should already be verified so emails do not land in spam.',
    ],
  },
  {
    provider: 'meta_social', name: 'Facebook Page & Instagram (posting, inbox, numbers)', category: 'Marketing',
    description: 'Publishes approved Marketing posts at their go-live time, brings new comments and messages into Marketing → Social inbox (replies go back from there) and fetches likes, reach and followers. After saving the app keys, press "Connect Facebook & Instagram" in Marketing → Brand accounts.',
    fields: [
      { key: 'app_id', label: 'Meta App ID', placeholder: 'Meta for Developers → your app → App settings → Basic' },
      { key: 'app_secret', label: 'App secret', secret: true },
      { key: 'verify_token', label: 'Webhook verify token (any long text you choose)', secret: true },
      { key: 'page_id', label: 'Facebook Page ID (filled by the Connect button)', optional: true },
      { key: 'instagram_id', label: 'Instagram business account ID (filled by the Connect button)', optional: true },
      { key: 'page_access_token', label: 'Page access token (filled by the Connect button)', secret: true, optional: true },
    ],
    external: [
      'In Meta for Developers create a Business app, add "Facebook Login for Business", "Instagram" and "Webhooks". Add <your site>/api/public/social/oauth/meta as a valid OAuth redirect address.',
      'Webhooks: for Page subscribe to feed and messages, for Instagram to comments, mentions and messages, with callback <your site>/api/public/social/meta-webhook and the same verify token. The Instagram account must be a Business/Creator account linked to the Page. Ask Meta to approve the permissions (App Review) before going live.',
    ],
  },
  {
    provider: 'linkedin_social', name: 'LinkedIn Company Page (posting, comments, numbers)', category: 'Marketing',
    description: 'Publishes approved Marketing posts to the company page, reads new comments into the Social inbox (replies go back from there) and fetches impressions, likes and followers. After saving the app keys, press "Connect LinkedIn" in Marketing → Brand accounts.',
    fields: [
      { key: 'client_id', label: 'LinkedIn app Client ID' },
      { key: 'client_secret', label: 'Client secret', secret: true },
      { key: 'organization_id', label: 'Company page ID (number in linkedin.com/company/<number>/admin)', placeholder: '12345678' },
      { key: 'access_token', label: 'Access token (filled by the Connect button)', secret: true, optional: true },
    ],
    external: ['At linkedin.com/developers create an app linked to the company page, request the "Community Management API" product, and add <your site>/api/public/social/oauth/linkedin as an authorised redirect address. The person who presses Connect must be a page admin. LinkedIn asks to reconnect every 60 days; the app reminds you.'],
  },
  {
    provider: 'zoho_invoice', name: 'Zoho Invoice', category: 'Finance', canSync: true,
    description: 'Reads invoices and payment status into Accounts & Finance. Read-only: invoices and GST stay in Zoho.',
    fields: [
      { key: 'data_center', label: 'Zoho data centre', options: [{ value: 'in', label: 'India (zoho.in)' }, { value: 'com', label: 'Global (zoho.com)' }, { value: 'eu', label: 'Europe (zoho.eu)' }] },
      { key: 'organization_id', label: 'Organization ID', placeholder: 'From Zoho Invoice → Settings → Organization' },
      { key: 'client_id', label: 'Client ID', secret: true }, { key: 'client_secret', label: 'Client secret', secret: true },
      { key: 'refresh_token', label: 'Refresh token (scope ZohoInvoice.invoices.READ)', secret: true },
    ],
    external: ['Create a Self Client at api-console.zoho.in (or .com) and generate a refresh token with scope ZohoInvoice.invoices.READ.'],
  },
  {
    provider: 'meta_leads', name: 'Meta Lead Ads', category: 'Marketing',
    description: 'Facebook / Instagram lead forms arrive in the CRM automatically.',
    fields: [{ key: 'app_secret', label: 'App secret', secret: true }, { key: 'page_access_token', label: 'Page access token', secret: true }, { key: 'verify_token', label: 'Webhook verify token', secret: true }],
    external: ['In Meta for Developers, set the webhook URL to <your site>/api/public/meta-leads (Page → leadgen) and use the same verify token.'],
  },
  {
    provider: 'zoho_books', name: 'Zoho Books', category: 'Finance',
    description: 'Accounting: connect your Zoho Books organisation so Accounts & Finance can work with it. Books stays the source of truth.',
    fields: [{ key: 'data_center', label: 'Zoho data centre', options: [{ value: 'in', label: 'India (zoho.in)' }, { value: 'com', label: 'Global (zoho.com)' }, { value: 'eu', label: 'Europe (zoho.eu)' }] }, { key: 'organization_id', label: 'Organization ID', placeholder: 'Zoho Books → Settings → Organization profile' }, { key: 'client_id', label: 'Client ID', secret: true }, { key: 'client_secret', label: 'Client secret', secret: true }, { key: 'refresh_token', label: 'Refresh token (scope ZohoBooks.fullaccess.all)', secret: true }],
    external: ['Create a Self Client at api-console.zoho.in and generate a refresh token with scope ZohoBooks.fullaccess.all.'],
  },
  {
    provider: 'razorpay', name: 'Razorpay', category: 'Payments',
    description: 'Online payments with Razorpay. Keys are stored encrypted and only used on the server.',
    fields: [{ key: 'key_id', label: 'Key ID', placeholder: 'rzp_live_... or rzp_test_...' }, { key: 'key_secret', label: 'Key secret', secret: true }, { key: 'webhook_secret', label: 'Webhook secret', secret: true }],
    external: ['Razorpay Dashboard → Account & Settings → API Keys. Webhook secret: Settings → Webhooks.'],
  },
  {
    provider: 'zoho_payments', name: 'Zoho Payments', category: 'Payments',
    description: 'Online payments with Zoho Payments. Keys are stored encrypted and only used on the server.',
    fields: [{ key: 'data_center', label: 'Zoho data centre', options: [{ value: 'in', label: 'India (zoho.in)' }, { value: 'com', label: 'Global (zoho.com)' }, { value: 'eu', label: 'Europe (zoho.eu)' }] }, { key: 'account_id', label: 'Account ID', placeholder: 'Zoho Payments → Settings → Developer space' }, { key: 'client_id', label: 'Client ID', secret: true }, { key: 'client_secret', label: 'Client secret', secret: true }, { key: 'refresh_token', label: 'Refresh token (scope ZohoPay.payments.READ)', secret: true }],
    external: ['Create a Self Client at api-console.zoho.in and generate a refresh token with Zoho Payments scopes.'],
  },
];

export const integrationDef = (p: string) => integrationCatalog.find(d => d.provider === p);

/** Which fields must be filled before an integration can be saved as connected. */
export function missingFields(def: IntegrationDef, config: Record<string, string>, savedSecrets: boolean, secrets: Record<string, string>): string[] {
  return def.fields.filter(f => !f.optional).filter(f => f.secret ? !(savedSecrets || secrets[f.key]?.trim()) : !config[f.key]?.trim()).map(f => f.label);
}

/** Masks a secret for display: never more than the last 4 characters. */
export const maskSecret = (v: string) => (v.length <= 4 ? '••••' : `••••${v.slice(-4)}`);
