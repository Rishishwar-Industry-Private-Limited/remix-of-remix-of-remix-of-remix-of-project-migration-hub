import { useState } from "react";
import { toast } from "sonner";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { letterRpc, type CompanyProfile } from "@/lib/letter-gard/api";
export function CompanyProfileEditor({ initial, onSaved }: { initial: CompanyProfile | null; onSaved: () => void }) {
 const [value,setValue]=useState<CompanyProfile>(initial ?? {organisation_name:"Riloyd Business Research & Development Services",office_address:"",website:"www.riloyd.in",contact_email:"",contact_phone:""});
 const [busy,setBusy]=useState(false);
 return <form className="max-w-3xl space-y-4" onSubmit={async e=>{e.preventDefault();setBusy(true);try{await letterRpc("letter_gard_company_save",{_data:value});toast.success("Company details saved");onSaved();}catch(e){toast.error(e instanceof Error?e.message:"Could not save");}finally{setBusy(false);}}}>
 <h3 className="text-lg font-semibold">Company profile</h3><div className="grid gap-4 sm:grid-cols-2">{([["organisation_name","Company name"],["office_address","Office address"],["website","Website"],["contact_email","Company email"],["contact_phone","Company phone"]] as const).map(([key,label])=><div key={key} className="grid gap-1.5"><Label htmlFor={`company-${key}`}>{label}</Label><Input id={`company-${key}`} value={value[key]} type={key==="contact_email"?"email":"text"} required={key==="organisation_name"} onChange={e=>setValue({...value,[key]:e.target.value})}/></div>)}</div><Button disabled={busy}><Save className="size-4"/>Save company profile</Button></form>;
}
