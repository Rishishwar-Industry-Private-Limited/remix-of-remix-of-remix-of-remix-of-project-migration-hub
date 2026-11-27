import {useQuery} from "@tanstack/react-query";
import {toast} from "sonner";
import {Button} from "@/components/ui/button";
import {supabase} from "@/integrations/supabase/client";
import type {LetterRecord} from "@/lib/letter-gard/rules";
import {savedLetterDocument} from "@/lib/letter-gard/document";
import {downloadLetterBlob,letterPdf} from "@/lib/letter-gard/pdf-browser";
export function LetterVersions({letter}:{letter:LetterRecord}) {
 const q=useQuery({queryKey:["letter-versions",letter.id,letter.revision],queryFn:async()=>{const {data,error}=await supabase.from("letter_gard_versions").select("id,revision,snapshot,reason,created_at").eq("letter_id",letter.id).order("created_at",{ascending:false});if(error)throw new Error(error.message);return data;}});
 if(!q.data?.length)return null;
 return <section className="space-y-3"><h3 className="font-semibold">Previous issued versions</h3>{q.data.map(v=><div key={v.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2 text-sm"><div><b>Version {v.revision}</b><p>{v.reason}</p></div><Button size="sm" variant="outline" onClick={()=>{const snapshot=v.snapshot as unknown as LetterRecord;void savedLetterDocument(snapshot,{watermark:"SUPERSEDED"}).then(html=>letterPdf(html)).then(blob=>downloadLetterBlob(blob,`${letter.letter_number}-v${v.revision}-superseded`)).catch(()=>toast.error("Version PDF unavailable"));}}>Download version PDF</Button></div>)}</section>;
}
