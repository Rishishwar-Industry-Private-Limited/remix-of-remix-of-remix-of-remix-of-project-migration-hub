// Every ready-made email and WhatsApp message (English + Hindi), used by the WhatsApp and Email composers,
// the template library, and the Meta (WhatsApp Business) template format. Browser-safe and tested.
// Text uses {field} placeholders; a [[ ... ]] part disappears when a field inside it is left blank.

export type MsgField = 'name' | 'amount' | 'link' | 'reference' | 'date' | 'time' | 'status' | 'note';
export type MsgLang = 'en' | 'hi';
export type MsgGroup = 'Leads & sales' | 'Payments' | 'Applications & forms' | 'Support' | 'Jobs & HR' | 'Volunteers' | 'Events & feedback';
type Text = { subject: string; body: string };
type Def = { key: string; group: MsgGroup; label: string; meta: 'UTILITY' | 'MARKETING'; en: Text; hi: Text };

const defs = [
  // ── Leads & sales ──
  { key: 'greeting', group: 'Leads & sales', label: 'Greeting', meta: 'UTILITY',
    en: { subject: 'Greetings from RILOYD', body: 'Hello[[ {name}]], greetings from RILOYD. How can we help you today?' },
    hi: { subject: 'RILOYD की ओर से नमस्ते', body: 'नमस्ते[[ {name}]], RILOYD की ओर से शुभकामनाएँ। आज हम आपकी क्या मदद कर सकते हैं?' } },
  { key: 'enquiry_reply', group: 'Leads & sales', label: 'Reply to an enquiry', meta: 'UTILITY',
    en: { subject: 'Thank you for contacting RILOYD', body: 'Hello[[ {name}]], thank you for contacting RILOYD[[ about {note}]]. Our team will call you shortly — you can also reply here with your questions.' },
    hi: { subject: 'RILOYD से संपर्क करने के लिए धन्यवाद', body: 'नमस्ते[[ {name}]],[[ {note} के बारे में]] RILOYD से संपर्क करने के लिए धन्यवाद। हमारी टीम जल्द ही आपको कॉल करेगी — आप अपने सवाल यहाँ भी भेज सकते हैं।' } },
  { key: 'programme_info', group: 'Leads & sales', label: 'Programme details', meta: 'MARKETING',
    en: { subject: 'Details of the RILOYD programme', body: 'Hello[[ {name}]], here are the details of the RILOYD programme you asked about:[[\n{link}]]\nReply here if you would like a call from our team.' },
    hi: { subject: 'RILOYD प्रोग्राम की जानकारी', body: 'नमस्ते[[ {name}]], आपने जिस RILOYD प्रोग्राम के बारे में पूछा था, उसकी जानकारी यहाँ है:[[\n{link}]]\nअगर आप हमारी टीम से कॉल चाहते हैं तो यहाँ जवाब दें।' } },
  { key: 'referral_invite', group: 'Leads & sales', label: 'Share my referral link', meta: 'MARKETING',
    en: { subject: 'Register with RILOYD using my link', body: 'Hello[[ {name}]], register for RILOYD programmes using my personal link so I can guide you step by step:[[\n{link}]]' },
    hi: { subject: 'मेरे लिंक से RILOYD में रजिस्टर करें', body: 'नमस्ते[[ {name}]], मेरे पर्सनल लिंक से RILOYD प्रोग्राम में रजिस्टर करें ताकि मैं हर कदम पर आपकी मदद कर सकूँ:[[\n{link}]]' } },
  { key: 'follow_up', group: 'Leads & sales', label: 'Follow-up', meta: 'UTILITY',
    en: { subject: 'Following up — RILOYD', body: 'Hello[[ {name}]], just following up on our last conversation. Please let us know a good time to talk.' },
    hi: { subject: 'फ़ॉलो-अप — RILOYD', body: 'नमस्ते[[ {name}]], हमारी पिछली बातचीत के बारे में याद दिला रहे हैं। कृपया बताएँ कि बात करने का सही समय कब है।' } },
  { key: 'meeting', group: 'Leads & sales', label: 'Meeting reminder', meta: 'UTILITY',
    en: { subject: 'Meeting reminder[[ — {date}]]', body: 'Hello[[ {name}]], reminder for our meeting[[ on {date}]][[ at {time}]].[[\nJoin here: {link}]]' },
    hi: { subject: 'मीटिंग रिमाइंडर[[ — {date}]]', body: 'नमस्ते[[ {name}]], हमारी मीटिंग का रिमाइंडर[[ — {date}]][[, {time}]][[\nयहाँ जुड़ें: {link}]]' } },
  // ── Payments ──
  { key: 'payment_link', group: 'Payments', label: 'Send payment link', meta: 'UTILITY',
    en: { subject: 'Your RILOYD payment link', body: 'Hello[[ {name}]], please complete your payment[[ of ₹{amount}]] using this link:[[\n{link}]]\nShare the transaction ID with us after paying.' },
    hi: { subject: 'आपका RILOYD पेमेंट लिंक', body: 'नमस्ते[[ {name}]], कृपया इस लिंक से अपना[[ ₹{amount} का]] पेमेंट पूरा करें:[[\n{link}]]\nपेमेंट के बाद ट्रांज़ैक्शन ID हमें भेजें।' } },
  { key: 'payment_reminder', group: 'Payments', label: 'Payment reminder', meta: 'UTILITY',
    en: { subject: 'Payment pending[[ — {reference}]]', body: 'Hello[[ {name}]], your registration[[ (Ref: {reference})]] is waiting for payment. Please complete it to continue:[[\n{link}]]' },
    hi: { subject: 'पेमेंट बाकी है[[ — {reference}]]', body: 'नमस्ते[[ {name}]], आपका रजिस्ट्रेशन[[ (Ref: {reference})]] पेमेंट के इंतज़ार में है। आगे बढ़ने के लिए कृपया पेमेंट पूरा करें:[[\n{link}]]' } },
  { key: 'payment_received', group: 'Payments', label: 'Payment received', meta: 'UTILITY',
    en: { subject: 'Payment received[[ — {reference}]]', body: 'Hello[[ {name}]], we have received your payment[[ of ₹{amount}]][[ (Ref: {reference})]]. Thank you! It will show as verified once our accounts team checks it.' },
    hi: { subject: 'पेमेंट मिल गया[[ — {reference}]]', body: 'नमस्ते[[ {name}]], हमें आपका[[ ₹{amount} का]] पेमेंट मिल गया है[[ (Ref: {reference})]]। धन्यवाद! अकाउंट्स टीम की जाँच के बाद यह वेरिफ़ाइड दिखेगा।' } },
  { key: 'payment_verified', group: 'Payments', label: 'Payment verified', meta: 'UTILITY',
    en: { subject: 'Payment verified[[ — {reference}]]', body: 'Hello[[ {name}]], your payment[[ of ₹{amount}]][[ (Ref: {reference})]] has been verified by our accounts team. Your receipt is available in your portal.' },
    hi: { subject: 'पेमेंट वेरिफ़ाइड[[ — {reference}]]', body: 'नमस्ते[[ {name}]], आपका[[ ₹{amount} का]] पेमेंट[[ (Ref: {reference})]] हमारी अकाउंट्स टीम ने वेरिफ़ाई कर दिया है। आपकी रसीद आपके पोर्टल में उपलब्ध है।' } },
  { key: 'payment_problem', group: 'Payments', label: 'Transaction ID not matched', meta: 'UTILITY',
    en: { subject: 'Please check your transaction ID[[ — {reference}]]', body: 'Hello[[ {name}]], we could not match the transaction ID you shared[[ for {reference}]]. Please check it and send the correct transaction ID or a payment screenshot.' },
    hi: { subject: 'कृपया अपनी ट्रांज़ैक्शन ID जाँचें[[ — {reference}]]', body: 'नमस्ते[[ {name}]], आपने[[ {reference} के लिए]] जो ट्रांज़ैक्शन ID भेजी है वह हमारे रिकॉर्ड से मेल नहीं खाती। कृपया सही ट्रांज़ैक्शन ID या पेमेंट का स्क्रीनशॉट भेजें।' } },
  { key: 'refund_processed', group: 'Payments', label: 'Refund processed', meta: 'UTILITY',
    en: { subject: 'Refund processed[[ — {reference}]]', body: 'Hello[[ {name}]], your refund[[ of ₹{amount}]][[ (Ref: {reference})]] has been processed. It usually reaches your account in 5–7 working days.' },
    hi: { subject: 'रिफ़ंड प्रोसेस हो गया[[ — {reference}]]', body: 'नमस्ते[[ {name}]], आपका[[ ₹{amount} का]] रिफ़ंड[[ (Ref: {reference})]] प्रोसेस कर दिया गया है। यह आमतौर पर 5–7 कार्य दिवसों में आपके खाते में पहुँच जाता है।' } },
  // ── Applications & forms ──
  { key: 'form_received', group: 'Applications & forms', label: 'Form received (welcome)', meta: 'UTILITY',
    en: { subject: 'We received your form[[ — {reference}]]', body: 'Hello[[ {name}]], thank you — we have received your form.[[ Your reference number is *{reference}*.]] You can check progress anytime at riloyd.in/track-application.' },
    hi: { subject: 'आपका फ़ॉर्म मिल गया[[ — {reference}]]', body: 'नमस्ते[[ {name}]], धन्यवाद — हमें आपका फ़ॉर्म मिल गया है।[[ आपका रेफ़रेंस नंबर *{reference}* है।]] आप riloyd.in/track-application पर कभी भी प्रगति देख सकते हैं।' } },
  { key: 'status_update', group: 'Applications & forms', label: 'Application status update', meta: 'UTILITY',
    en: { subject: 'Update on your application[[ — {reference}]]', body: 'Hello[[ {name}]], here is an update on your application[[ {reference}]]:[[ *{status}*.]] Track it anytime at riloyd.in/track-application.' },
    hi: { subject: 'आपके आवेदन की अपडेट[[ — {reference}]]', body: 'नमस्ते[[ {name}]], आपके आवेदन[[ {reference}]] की अपडेट:[[ *{status}*।]] आप riloyd.in/track-application पर कभी भी स्थिति देख सकते हैं।' } },
  { key: 'documents_needed', group: 'Applications & forms', label: 'Documents needed', meta: 'UTILITY',
    en: { subject: 'Documents needed[[ — {reference}]]', body: 'Hello[[ {name}]], to continue your application[[ {reference}]] we need these documents:[[ {note}.]] Please upload them in your portal or reply here.' },
    hi: { subject: 'दस्तावेज़ चाहिए[[ — {reference}]]', body: 'नमस्ते[[ {name}]], आपके आवेदन[[ {reference}]] को आगे बढ़ाने के लिए हमें ये दस्तावेज़ चाहिए:[[ {note}।]] कृपया इन्हें अपने पोर्टल में अपलोड करें या यहाँ भेजें।' } },
  { key: 'application_approved', group: 'Applications & forms', label: 'Application approved', meta: 'UTILITY',
    en: { subject: 'Congratulations — your application is approved', body: 'Congratulations[[ {name}]]! Your application[[ {reference}]] has been approved. Our team will share the next steps with you shortly.' },
    hi: { subject: 'बधाई हो — आपका आवेदन स्वीकृत हो गया', body: 'बधाई हो[[ {name}]]! आपका आवेदन[[ {reference}]] स्वीकृत हो गया है। हमारी टीम जल्द ही आगे के कदम आपके साथ साझा करेगी।' } },
  { key: 'application_not_selected', group: 'Applications & forms', label: 'Application not selected', meta: 'UTILITY',
    en: { subject: 'Update on your application[[ — {reference}]]', body: 'Hello[[ {name}]], thank you for applying[[ ({reference})]]. After careful review we are unable to take your application forward this time. You are welcome to apply again in the next round.' },
    hi: { subject: 'आपके आवेदन की अपडेट[[ — {reference}]]', body: 'नमस्ते[[ {name}]], आवेदन करने के लिए धन्यवाद[[ ({reference})]]। ध्यान से समीक्षा के बाद इस बार हम आपका आवेदन आगे नहीं बढ़ा पा रहे हैं। अगले राउंड में आप फिर से आवेदन कर सकते हैं।' } },
  // ── Support ──
  { key: 'ticket_received', group: 'Support', label: 'Support request received', meta: 'UTILITY',
    en: { subject: 'We received your support request[[ — {reference}]]', body: 'Hello[[ {name}]], we have received your support request[[ *{reference}*]]. Our team will reply within one working day.' },
    hi: { subject: 'आपकी सहायता रिक्वेस्ट मिल गई[[ — {reference}]]', body: 'नमस्ते[[ {name}]], हमें आपकी सहायता रिक्वेस्ट[[ *{reference}*]] मिल गई है। हमारी टीम एक कार्य दिवस में जवाब देगी।' } },
  { key: 'ticket_resolved', group: 'Support', label: 'Support request resolved', meta: 'UTILITY',
    en: { subject: 'Your support request is resolved[[ — {reference}]]', body: 'Hello[[ {name}]], your support request[[ {reference}]] is resolved. Please tell us how we did:[[\n{link}]]' },
    hi: { subject: 'आपकी सहायता रिक्वेस्ट हल हो गई[[ — {reference}]]', body: 'नमस्ते[[ {name}]], आपकी सहायता रिक्वेस्ट[[ {reference}]] हल कर दी गई है। कृपया बताएँ हमारी सेवा कैसी रही:[[\n{link}]]' } },
  // ── Jobs & HR ──
  { key: 'interview_invite', group: 'Jobs & HR', label: 'Interview invitation', meta: 'UTILITY',
    en: { subject: 'Interview invitation — RILOYD[[ — {date}]]', body: 'Hello[[ {name}]], you are invited for an interview with RILOYD[[ on {date}]][[ at {time}]].[[\nDetails / join link: {link}]]\nPlease reply to confirm.' },
    hi: { subject: 'इंटरव्यू आमंत्रण — RILOYD[[ — {date}]]', body: 'नमस्ते[[ {name}]], आपको RILOYD में इंटरव्यू के लिए आमंत्रित किया गया है[[ — {date}]][[, {time}]]।[[\nजानकारी / जुड़ने का लिंक: {link}]]\nकृपया जवाब देकर पुष्टि करें।' } },
  { key: 'offer_letter', group: 'Jobs & HR', label: 'Offer letter ready', meta: 'UTILITY',
    en: { subject: 'Your RILOYD offer letter', body: 'Congratulations[[ {name}]]! Your offer letter from RILOYD is ready.[[ View it here: {link}]] Please reply to accept or ask any questions.' },
    hi: { subject: 'आपका RILOYD ऑफ़र लेटर', body: 'बधाई हो[[ {name}]]! RILOYD की ओर से आपका ऑफ़र लेटर तैयार है।[[ यहाँ देखें: {link}]] स्वीकार करने या कोई सवाल पूछने के लिए जवाब दें।' } },
  { key: 'joining_reminder', group: 'Jobs & HR', label: 'Joining day reminder', meta: 'UTILITY',
    en: { subject: 'Your joining day at RILOYD[[ — {date}]]', body: 'Hello[[ {name}]], a reminder that your joining day at RILOYD is[[ {date}]][[ at {time}]]. Please bring your ID proof and documents.' },
    hi: { subject: 'RILOYD में आपकी जॉइनिंग[[ — {date}]]', body: 'नमस्ते[[ {name}]], याद दिला दें कि RILOYD में आपकी जॉइनिंग[[ {date}]][[, {time}]] को है। कृपया अपना ID प्रूफ़ और दस्तावेज़ साथ लाएँ।' } },
  // ── Volunteers ──
  { key: 'volunteer_welcome', group: 'Volunteers', label: 'Volunteer welcome', meta: 'UTILITY',
    en: { subject: 'Welcome to RILOYD — your volunteer ID', body: 'Welcome to RILOYD[[ {name}]]! Your volunteer ID is[[ *{reference}*]]. Sign in to your volunteer dashboard here:[[ {link}]]' },
    hi: { subject: 'RILOYD में स्वागत है — आपकी वॉलंटियर ID', body: 'RILOYD में आपका स्वागत है[[ {name}]]! आपकी वॉलंटियर ID[[ *{reference}*]] है। अपने वॉलंटियर डैशबोर्ड में यहाँ साइन इन करें:[[ {link}]]' } },
  { key: 'kyc_reminder', group: 'Volunteers', label: 'KYC reminder', meta: 'UTILITY',
    en: { subject: 'Please complete your KYC', body: 'Hello[[ {name}]], please complete your KYC so that your earnings can be paid:[[ {link}]]' },
    hi: { subject: 'कृपया अपना KYC पूरा करें', body: 'नमस्ते[[ {name}]], कृपया अपना KYC पूरा करें ताकि आपकी कमाई का भुगतान हो सके:[[ {link}]]' } },
  { key: 'withdrawal_paid', group: 'Volunteers', label: 'Withdrawal paid', meta: 'UTILITY',
    en: { subject: 'Your withdrawal is paid[[ — ₹{amount}]]', body: 'Hello[[ {name}]], your withdrawal[[ of ₹{amount}]] has been paid[[ (UTR {reference})]]. Thank you for your work with RILOYD!' },
    hi: { subject: 'आपका विदड्रॉल भुगतान हो गया[[ — ₹{amount}]]', body: 'नमस्ते[[ {name}]], आपके[[ ₹{amount} के]] विदड्रॉल का भुगतान कर दिया गया है[[ (UTR {reference})]]। RILOYD के साथ काम करने के लिए धन्यवाद!' } },
  // ── Events & feedback ──
  { key: 'event_invite', group: 'Events & feedback', label: 'Event / session invite', meta: 'MARKETING',
    en: { subject: 'You are invited — RILOYD session[[ — {date}]]', body: 'Hello[[ {name}]], you are invited to a RILOYD session[[ on {date}]][[ at {time}]].[[\nRegister / join: {link}]]' },
    hi: { subject: 'आमंत्रण — RILOYD सेशन[[ — {date}]]', body: 'नमस्ते[[ {name}]], आपको RILOYD सेशन में आमंत्रित किया गया है[[ — {date}]][[, {time}]]।[[\nरजिस्टर करें / जुड़ें: {link}]]' } },
  { key: 'feedback_request', group: 'Events & feedback', label: 'Ask for feedback', meta: 'MARKETING',
    en: { subject: 'One minute for your feedback?', body: 'Hello[[ {name}]], thank you for being with RILOYD. Could you share quick feedback? It takes one minute:[[ {link}]]' },
    hi: { subject: 'क्या आप एक मिनट में फ़ीडबैक देंगे?', body: 'नमस्ते[[ {name}]], RILOYD के साथ जुड़ने के लिए धन्यवाद। क्या आप एक छोटा-सा फ़ीडबैक देंगे? सिर्फ़ एक मिनट लगेगा:[[ {link}]]' } },
  { key: 'thank_you', group: 'Events & feedback', label: 'Thank you', meta: 'UTILITY',
    en: { subject: 'Thank you from RILOYD', body: 'Thank you[[ {name}]] for choosing RILOYD. We are always here to help — just reply to this message.' },
    hi: { subject: 'RILOYD की ओर से धन्यवाद', body: 'RILOYD चुनने के लिए धन्यवाद[[ {name}]]। हम हमेशा आपकी मदद के लिए हैं — बस इस मैसेज का जवाब दें।' } },
] as const satisfies readonly Def[];

export type MsgKey = (typeof defs)[number]['key'];
export const MSG_GROUPS: MsgGroup[] = ['Leads & sales', 'Payments', 'Applications & forms', 'Support', 'Jobs & HR', 'Volunteers', 'Events & feedback'];
export const fieldLabels: Record<MsgField, string> = { name: 'Name', amount: 'Amount (₹)', link: 'Link', reference: 'Reference / ID', date: 'Date', time: 'Time', status: 'Status', note: 'Details' };
const sample: Record<MsgField, string> = { name: 'Asha', amount: '1500', link: 'https://riloyd.in/pay', reference: 'RIL-2026-0042', date: '25 November', time: '11:00 AM', status: 'Under review', note: 'Aadhaar card, marksheet' };
const ORDER: MsgField[] = ['name', 'reference', 'amount', 'status', 'date', 'time', 'link', 'note'];

const fieldsIn = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1] as MsgField);
export type MsgTemplate = Def & { key: MsgKey; needs: MsgField[] };
export const msgTemplates: MsgTemplate[] = (defs as readonly Def[]).map(d => {
  const used = new Set([...fieldsIn(d.en.body), ...fieldsIn(d.en.subject)]);
  return { ...d, key: d.key as MsgKey, needs: ORDER.filter(f => used.has(f)) };
});
export const findTemplate = (key: string) => msgTemplates.find(t => t.key === key);

export type MsgFields = Partial<Record<MsgField, string>>;
/** Fill placeholders; a [[ … ]] part containing a blank field is dropped, so nothing reads "Hello ,". */
export function fill(text: string, f: MsgFields): string {
  const val = (k: string) => (f[k as MsgField] ?? '').trim();
  return text
    .replace(/\[\[([\s\S]*?)\]\]/g, (_, part: string) => fieldsIn(part).every(k => val(k)) ? part : '')
    .replace(/\{(\w+)\}/g, (_, k: string) => val(k));
}

export const signOff: Record<MsgLang, string> = { en: 'Regards,\nTeam RILOYD', hi: 'सादर,\nटीम RILOYD' };
/** WhatsApp text, email subject and email body (with sign-off) for one template. */
export function renderTemplate(key: MsgKey, f: MsgFields, lang: MsgLang = 'en') {
  const t = findTemplate(key) ?? msgTemplates[0]!;
  const text = fill(t[lang].body, f);
  return { subject: fill(t[lang].subject, f), text, emailBody: `${text}\n\n${signOff[lang]}` };
}

/**
 * The template in Meta's format for WhatsApp Business (submit in WhatsApp Manager for approval):
 * every field becomes {{1}}, {{2}} … in order of first use, with a sample value for each.
 */
export function metaTemplate(key: MsgKey, lang: MsgLang = 'en') {
  const t = findTemplate(key) ?? msgTemplates[0]!;
  const raw = t[lang].body.replace(/\[\[|\]\]/g, '');
  const order: MsgField[] = [];
  const body = raw.replace(/\{(\w+)\}/g, (_, k: string) => { const f = k as MsgField; if (!order.includes(f)) order.push(f); return `{{${order.indexOf(f) + 1}}}`; });
  return { name: `riloyd_${t.key}`, language: lang, category: t.meta, body, fields: order, example: order.map(f => sample[f]) };
}
/** Sample values for previews. */
export const sampleFields: MsgFields = sample;
