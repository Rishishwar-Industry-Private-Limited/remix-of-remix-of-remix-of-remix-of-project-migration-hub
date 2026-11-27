import { useState } from "react";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { letterRpc, type LetterWorkspaceData } from "@/lib/letter-gard/api";
import { DOCUMENT_TEMPLATES } from "@/lib/letter-gard/templates";
export function TemplateAccess({workspace,onSaved}:{workspace:LetterWorkspaceData;onSaved:()=>void}) {
 const [template,setTemplate]=useState("Custom Letter");const [department,setDepartment]=useState("");const [email,setEmail]=useState("");const [enabled,setEnabled]=useState(true);const [busy,setBusy]=useState(false);
 return <section className="space-y-4 border-t border-border pt-5"><h3 className="font-semibold">Department & user template access</h3><form className="grid gap-4 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();setBusy(true);try{await letterRpc("letter_gard_template_grant",{_template:template,_department:email?null:department,_email:email||null,_enabled:enabled});toast.success("Template access updated");onSaved();}catch(e){toast.error(e instanceof Error?e.message:"Could not save");}finally{setBusy(false);}}}>
 <div><Label>Template</Label><select aria-label="Access template" value={template} onChange={e=>setTemplate(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">{["Custom Letter",...DOCUMENT_TEMPLATES.map(t=>t.name)].map(n=><option key={n}>{n}</option>)}</select></div>
 <div><Label>Department</Label><select aria-label="Access department" value={department} disabled={Boolean(email)} required={!email} onChange={e=>setDepartment(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Select department</option>{workspace.departments?.map(d=><option key={d}>{d}</option>)}</select></div><div><Label htmlFor="template-user-email">Specific verified user email (optional)</Label><Input id="template-user-email" type="email" value={email} onChange={e=>setEmail(e.target.value)}/></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>Template enabled</label><Button disabled={busy}><ShieldCheck className="size-4"/>Save template access</Button></form>
 <div className="divide-y divide-border">{workspace.template_access?.map(a=><div key={a.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{a.template_name} · {a.email??a.department}</span><strong>{a.enabled?"Enabled":"Disabled"}</strong></div>)}</div></section>;
}
