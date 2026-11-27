// Server-only: reads new Meta Lead Ads leads from the Graph API and routes them into the CRM (duplicates ignored).
// Shared by /api/public/meta-leads and the combined social webhook, so a Page can use either address.
import { contactFromLeadFields, metaLeadSourceId, type MetaLeadField } from "@/lib/meta-leads";

const GRAPH = "https://graph.facebook.com/v21.0";

/** Returns how many leads failed (Meta retries the delivery when any did). */
export async function saveMetaLeads(ids: string[], token: string): Promise<number> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let failed = 0;
  for (const id of ids) {
    try {
      const res = await fetch(`${GRAPH}/${id}?fields=field_data,created_time,ad_name,campaign_name,form_id`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) { failed++; console.error(`Meta leads: Graph API ${res.status} for lead ${id}: ${(await res.text()).slice(0, 500)}`); continue; }
      const lead = await res.json() as { field_data?: MetaLeadField[]; ad_name?: string; campaign_name?: string };
      const contact = contactFromLeadFields(lead.field_data);
      const title = `Meta Ads lead${lead.campaign_name ? ` · ${lead.campaign_name}` : lead.ad_name ? ` · ${lead.ad_name}` : ""}${contact.city ? ` · ${contact.city}` : ""}`;
      const { error } = await supabaseAdmin.rpc("crm_route_submission", {
        _source: "meta_ads", _source_id: await metaLeadSourceId(id), _full_name: contact.fullName, _email: contact.email, _phone: contact.phone,
        _company: contact.company, _title: title.slice(0, 200), _code: contact.referralCode, _acknowledgement: "", _amount: 0,
      } as never);
      if (error) { failed++; console.error(`Meta leads: CRM save failed for lead ${id}: ${error.code ?? ""} ${error.message}`); }
    } catch (e) { failed++; console.error(`Meta leads: lead ${id} failed`, e instanceof Error ? e.message : e); }
  }
  return failed;
}
