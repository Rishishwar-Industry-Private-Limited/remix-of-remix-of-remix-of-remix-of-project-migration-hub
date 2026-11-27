import {BadgeCheck,ShieldCheck,ShieldQuestion} from 'lucide-react';
import {verificationLabels,verificationStatus} from '@/lib/people/verification';
export function ProfileVerification({status}:{status?:string|null|undefined}) {
 const s=verificationStatus(status),Icon=s==='riloyd_approved'?ShieldCheck:s==='verified'?BadgeCheck:ShieldQuestion;
 return <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${s==='non_verified'?'text-muted-foreground':'text-primary'}`}><Icon className="size-4"/>{verificationLabels[s]}</span>;
}
