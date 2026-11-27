import { useState } from "react";
import { toast } from "sonner";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { letterRpc, type LetterWorkspaceData } from "@/lib/letter-gard/api";
import type { LetterRecord } from "@/lib/letter-gard/rules";
import { emptySignature, hasSignature, saveMySignature } from "@/lib/letter-gard/signature";
import { SignatureEditor } from "./signature-studio";
export function LetterApproval({letter,workspace,onApproved}:{letter:LetterRecord;workspace:LetterWorkspaceData;onApproved:()=>void}) {
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const last=workspace.letters.filter(l=>l.letter_number).map(l=>l.issue_date).sort().at(-1);
 const [issue,setIssue]=useState(today);const [release,setRelease]=useState(letter.release_date??today);
 const [signature,setSignature]=useState(workspace.signature??emptySignature(workspace.current_user.name));const [busy,setBusy]=useState(false);
 return <form className="space-y-4" onSubmit={async e=>{e.preventDefault();if(!hasSignature(signature)){toast.error("Add your signature first");return;}setBusy(true);try{await saveMySignature(signature);await letterRpc("letter_gard_approve",{_id:letter.id,_issue_date:issue,_release_date:release||issue});toast.success("Letter signed, approved and issued");onApproved();}catch(e){toast.error(e instanceof Error?e.message:"Approval failed");}finally{setBusy(false);}}}>
 <div className="border-y border-border py-3 text-sm"><b>{letter.title}</b><p>To: {letter.party}</p><p className="mt-2 whitespace-pre-wrap">{letter.content}</p></div>
 <div className="grid gap-4 sm:grid-cols-2"><div><Label htmlFor="approval-issue">Issue date</Label><Input id="approval-issue" type="date" required min={last} max={today} value={issue} onChange={e=>{setIssue(e.target.value);if(release<e.target.value)setRelease(e.target.value);}}/></div><div><Label htmlFor="approval-release">Release date</Label><Input id="approval-release" type="date" required min={issue} value={release} onChange={e=>setRelease(e.target.value)}/></div></div>
 <p className="text-sm text-muted-foreground">Last issued date: {last??"No issued letters"} · Approver: {workspace.current_user.name} · {workspace.current_user.email} · {workspace.current_user.phone}</p>
 <SignatureEditor contactName={workspace.current_user.name} value={signature} onChange={setSignature}/><Button disabled={busy}><Check className="size-4"/>{busy?"Approving…":"Sign, approve & issue"}</Button></form>;
}
