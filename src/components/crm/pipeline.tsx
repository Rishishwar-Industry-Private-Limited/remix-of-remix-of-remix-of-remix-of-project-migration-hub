import { DndContext,PointerSensor,KeyboardSensor,useSensor,useSensors,useDraggable,useDroppable,type DragEndEvent } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical,Calendar } from 'lucide-react';
import { Button } from '../ui/button';
import { stages,stageLabels } from '@/lib/crm/rules';
import type { getCrm } from '@/lib/crm.functions';
import { useState } from 'react';
import { inRange, pipelinePresets, presetRange, type PipelinePreset } from '@/lib/crm/pipeline-dates';
import { NewRecordTag,NewRecordsBar,type NewRecords } from '../dashboard/new-records';
import { CallButton } from './call-button';
import { LeadCardSummary, useLeadSummaries, type LeadAi } from './lead-ai-summary';
import { priorityRank } from '@/lib/crm/lead-summary';
import { leadTone, leadToneLabel, toneLegend, type LeadTone } from '@/lib/crm/pipeline-colors';
import { canMoveToStage, type PayState } from '@/lib/crm/lead-payment';
type Lead=Awaited<ReturnType<typeof getCrm>>['leads'][number];
const money=(n:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n);
function LeadCard({lead,name,phone,coord,open,move,busy,isNew,ai,tone,lostReason,txn,pay}:{lead:Lead;name:string;phone:string;coord:string;open:()=>void;move:(id:string,stage:typeof stages[number])=>void;busy:boolean;isNew:boolean;ai:LeadAi|undefined;tone:LeadTone|null;lostReason?:string|null;txn?:string;pay:PayState}){
 const {attributes,listeners,setNodeRef,transform,isDragging}=useDraggable({id:lead.id,disabled:busy});
 return <article ref={setNodeRef} style={transform?{transform:CSS.Translate.toString(transform)}:undefined} data-tone={tone??undefined} className={`lead-card rounded-md border p-3 ${isNew?'dash-new-row border-[var(--dash-success)]':'border-border bg-background'} ${isDragging?'z-50 opacity-70':''}`}>
  <div className="flex items-start gap-2"><Button variant="ghost" size="icon" className="h-7 w-6 shrink-0 cursor-grab touch-none" aria-label={`Drag ${lead.title}`} {...attributes} {...listeners}><GripVertical className="size-4"/></Button><Button variant="link" className="h-auto min-w-0 justify-start whitespace-normal p-0 text-left text-sm font-bold text-foreground" onClick={open}>{lead.title}</Button></div>
  {tone&&<span className="lead-tone-chip mt-2" data-tone={tone}>{leadToneLabel[tone]}{lead.stage==='lost'&&lostReason?` · ${lostReason}`:''}</span>}
  {isNew&&<NewRecordTag className="mt-2"/>}<dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs"><dt className="text-muted-foreground">Lead</dt><dd className="truncate font-medium">{name}</dd><dt className="text-muted-foreground">Coordinator</dt><dd className="truncate">{coord||'—'}</dd><dt className="text-muted-foreground">Amount</dt><dd className="font-bold tabular-nums">{money(lead.amount)}</dd>{txn&&<><dt className="text-muted-foreground">Transaction</dt><dd className="min-w-0 whitespace-pre-line break-words">{txn}</dd></>}</dl>
  <LeadCardSummary leadId={lead.id} ai={ai}/>
  {lead.next_follow_up&&<p className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground"><Calendar className="size-3"/>{lead.next_follow_up}</p>}
  <div className="mt-3"><CallButton compact leadId={lead.id} phone={phone} customer={name}/></div>
  <select aria-label={`Stage for ${lead.title}`} className="mt-2 h-8 w-full rounded border border-border bg-surface px-2 text-xs" value={lead.stage} disabled={busy} onChange={e=>move(lead.id,e.target.value as typeof stages[number])}>{stages.map(s=><option key={s} value={s} disabled={s!==lead.stage&&!canMoveToStage(s,pay,lead.referral_code??'').ok}>{stageLabels[s]}</option>)}</select>
 </article>;
}
function Column({stage,children,count,amount}:{stage:typeof stages[number];children:React.ReactNode;count:number;amount:number}){
 const {setNodeRef,isOver}=useDroppable({id:stage});
 return <section ref={setNodeRef} className={`min-h-96 min-w-0 border-t-2 p-3 ${isOver?'border-primary bg-primary/10':'border-border bg-surface'}`}><div className="mb-3 flex items-center justify-between"><h3 className="text-xs font-bold uppercase">{stageLabels[stage]}</h3><span className="text-xs text-muted-foreground">{count}</span></div><p className="mb-4 text-xs text-muted-foreground">{money(amount)}</p><div className="space-y-3">{children}</div></section>;
}
export function CrmPipeline({leads:all,customerName,customerPhone=()=>'',coordinatorName=()=>'',onOpen,onMove,busy,fresh,payState=()=>'none',verifiedRevenue=()=>0,hasActivity=()=>false,lostReason=()=>null,txnOf=()=>''}:{lostReason?:(leadId:string)=>string|null;payState?:(leadId:string)=>PayState;verifiedRevenue?:(leadId:string)=>number;hasActivity?:(leadId:string)=>boolean;txnOf?:(leadId:string)=>string;leads:Lead[];customerName:(id:string)=>string;customerPhone?:(id:string)=>string;coordinatorName?:(leadId:string)=>string;onOpen:(id:string)=>void;onMove:(id:string,stage:typeof stages[number])=>void;busy:boolean;fresh?:NewRecords}){
 const [preset,setPreset]=useState<PipelinePreset>('all');const [from,setFrom]=useState('');const [to,setTo]=useState('');
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
 const leads=inRange(all,presetRange(preset,today,from,to));
 const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:6}}),useSensor(KeyboardSensor));
 const end=(e:DragEndEvent)=>{const target=String(e.over?.id??'');if(stages.includes(target as typeof stages[number]))onMove(String(e.active.id),target as typeof stages[number]);};
 const ai=useLeadSummaries(leads.map(l=>l.id));
 const newCount=fresh?.count(leads.map(l=>({id:l.id,createdAt:l.created_at})))??0;
 return <DndContext sensors={sensors} onDragEnd={end}><div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by date added">{pipelinePresets.map(([k,l])=><Button key={k} size="sm" variant={preset===k?'default':'outline'} onClick={()=>setPreset(k)}>{l}</Button>)}{preset==='custom'&&<><input type="date" aria-label="From date" value={from} max={to||today} onChange={e=>setFrom(e.target.value)} className="h-8 rounded border border-border bg-surface px-2 text-xs"/><input type="date" aria-label="To date" value={to} min={from} max={today} onChange={e=>setTo(e.target.value)} className="h-8 rounded border border-border bg-surface px-2 text-xs"/></>}<span className="text-xs text-muted-foreground">{leads.length} of {all.length} leads (date added)</span></div>{fresh&&<NewRecordsBar what="leads" count={newCount} onSeeAll={fresh.seeAll}/>}<div className="mb-3 flex flex-wrap gap-x-5 gap-y-2 text-xs" aria-label="Colour codes">{toneLegend.map(g=><div key={g.stage} className="flex flex-wrap items-center gap-1.5"><span className="font-semibold">{stageLabels[g.stage]}:</span>{g.tones.map(t=><span key={t} className="lead-tone-chip" data-tone={t}>{leadToneLabel[t]}</span>)}</div>)}</div><div className="overflow-x-auto pb-4"><div className="grid min-w-[1250px] grid-cols-6 gap-3">{stages.map(s=>{const rows=leads.filter(l=>l.stage===s).sort((a,b)=>priorityRank(ai.get(a.id)?.priority)-priorityRank(ai.get(b.id)?.priority));return <Column key={s} stage={s} count={rows.length} amount={rows.reduce((n,l)=>n+l.amount,0)}>{rows.map(l=><LeadCard key={l.id} lostReason={lostReason(l.id)} lead={l} name={customerName(l.customer_id)} phone={customerPhone(l.customer_id)} coord={coordinatorName(l.id)} open={()=>onOpen(l.id)} move={onMove} busy={busy} isNew={!!fresh?.isNew(l.id,l.created_at)} ai={ai.get(l.id)} tone={leadTone({stage:l.stage,amount:l.amount,nextFollowUp:l.next_follow_up,pay:payState(l.id),verifiedRevenue:verifiedRevenue(l.id),hasActivity:hasActivity(l.id),today})} txn={txnOf(l.id)} pay={payState(l.id)}/>)}</Column>;})}</div></div></DndContext>;
}