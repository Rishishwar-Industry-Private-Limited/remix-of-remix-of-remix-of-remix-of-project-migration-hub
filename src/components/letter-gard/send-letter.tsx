import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Mail, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { LetterRecord } from "@/lib/letter-gard/rules";
import { archiveLetterPdf, savedLetterPdf } from "@/lib/letter-gard/pdf-browser";
import { sendIssuedLetterFn } from "@/lib/letter-gard/send.functions";
export function SendLetter({letter,onSent}:{letter:LetterRecord;onSent:()=>void}) {
 const send=useServerFn(sendIssuedLetterFn);const [busy,setBusy]=useState(false);
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 if(letter.status!=="approved"||letter.direction!=="outgoing")return null;
 const future=Boolean(letter.release_date&&letter.release_date>today);
 const deliver=async(channel:"email"|"whatsapp")=>{const target=String(letter.letter_details?.[channel==="email"?"recipientEmail":"recipientPhone"]??"");if(!target){toast.error(`Add recipient ${channel==="email"?"email":"WhatsApp number"} before approval`);return;}if(!window.confirm(`Send approved letter and a 7-day PDF link to ${target}?`))return;setBusy(true);try{const path=await archiveLetterPdf(letter,await savedLetterPdf(letter));await send({data:{letterId:letter.id,channel,documentPath:path}});toast.success(`${channel==="email"?"Email":"WhatsApp"} sent`);onSent();}catch(e){toast.error(e instanceof Error?e.message:"Not sent");}finally{setBusy(false);}};
 return <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={busy||future} onClick={()=>void deliver("email")}><Mail className="size-4"/>Send email</Button><Button type="button" size="sm" variant="outline" disabled={busy||future} onClick={()=>void deliver("whatsapp")}><MessageCircle className="size-4"/>Send WhatsApp</Button>{future&&<p className="w-full text-xs text-muted-foreground">Release scheduled: {letter.release_date}</p>}</div>;
}
