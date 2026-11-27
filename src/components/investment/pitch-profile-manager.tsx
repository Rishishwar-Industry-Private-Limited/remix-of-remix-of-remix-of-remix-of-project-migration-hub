import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, FileVideo, Link2, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, Panel, inputCls } from '@/components/work/common';
import { investmentDb as db } from './data';

export function PitchProfileManager({ funding }: { funding: { id: string; owner_user_id: string; status: string; pitch_video_path: string | null; pitch_video_name: string | null; public_share_enabled: boolean } }) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [shareLink, setShareLink] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['investment'] });
  const upload = async () => {
    if (!file) { toast.error('Choose an MP4 or WebM video'); return; }
    if (!['video/mp4', 'video/webm'].includes(file.type) || file.size > 100_000_000) { toast.error('Use an MP4 or WebM video under 100 MB'); return; }
    setBusy(true);
    const extension = file.name.toLowerCase().endsWith('.webm') ? 'webm' : 'mp4';
    const path = `${funding.owner_user_id}/funding/${funding.id}/pitch-video/${crypto.randomUUID()}.${extension}`;
    const uploaded = await db.storage.from('investment-documents').upload(path, file, { contentType: file.type, upsert: false });
    if (uploaded.error) { toast.error(uploaded.error.message); setBusy(false); return; }
    const { error } = await db.rpc('inv_set_pitch_video', { _funding: funding.id, _path: path, _name: file.name });
    if (error) { toast.error(error.message); await db.storage.from('investment-documents').remove([path]); }
    else { toast.success('Pitch video uploaded privately'); setFile(null); await refresh(); }
    setBusy(false);
  };
  const removeVideo = async () => {
    const { error } = await db.rpc('inv_set_pitch_video', { _funding: funding.id, _path: null, _name: null });
    if (error) toast.error(error.message); else { toast.success('Video removed from the pitch profile'); await refresh(); }
  };
  const share = async (enabled: boolean) => {
    setBusy(true); const { data: token, error } = await db.rpc('inv_pitch_share', { _funding: funding.id, _enabled: enabled }); setBusy(false);
    if (error) { toast.error(error.message); return; }
    setShareLink(token ? `${window.location.origin}/pitch/${token}` : ''); await refresh();
    toast.success(enabled ? 'New share link created; any earlier link no longer works' : 'Public share link switched off');
  };
  const copy = async () => { if (!shareLink) return; await navigator.clipboard.writeText(shareLink); toast.success('Share link copied'); };
  const viewVideo = async () => {
    if (!funding.pitch_video_path) return;
    const { data, error } = await db.storage.from('investment-documents').createSignedUrl(funding.pitch_video_path, 120);
    if (error) toast.error(error.message); else window.open(data.signedUrl, '_blank', 'noopener');
  };
  return <div className="grid gap-4">
    <Panel title="Professional pitch profile & video"><p className="text-sm text-muted-foreground">Your public profile uses the approved business details, pitch sections, funding requirement, equity and valuation. Add a founder video to make the share page complete.</p><div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]"><Field label="Pitch video (MP4 / WebM, up to 100 MB)"><input type="file" accept="video/mp4,video/webm" className={inputCls} onChange={event => setFile(event.target.files?.[0] ?? null)} /></Field><Button className="self-end" disabled={busy || !file} onClick={() => void upload()}><Upload className="size-4" />{busy ? 'Uploading…' : 'Upload video'}</Button></div>{funding.pitch_video_path && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-border p-3 text-sm"><FileVideo className="size-4 text-primary" /><span className="min-w-0 flex-1 truncate">{funding.pitch_video_name ?? 'Pitch video'}</span><Button size="sm" variant="outline" onClick={() => void viewVideo()}><ExternalLink className="size-3" />View</Button><Button size="sm" variant="ghost" onClick={() => void removeVideo()}><Trash2 className="size-3" />Remove</Button></div>}</Panel>
    <Panel title="Shareable investor page"><p className="text-sm text-muted-foreground">Only a published, RILOYD-approved funding profile can be shared. Contacts, bids, investor identities and private documents never appear on this page.</p><div className="mt-4 flex flex-wrap gap-2"><Button disabled={busy || funding.status !== 'published'} onClick={() => void share(true)}><Link2 className="size-4" />{funding.public_share_enabled ? 'Create a new share link' : 'Create share link'}</Button>{funding.public_share_enabled && <Button variant="outline" disabled={busy} onClick={() => void share(false)}>Switch off sharing</Button>}</div>{funding.status !== 'published' && <p className="mt-3 text-xs text-muted-foreground">Complete RM review and publication first; then return here to create the link.</p>}{shareLink && <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]"><input aria-label="Pitch share link" readOnly className={inputCls} value={shareLink} /><Button variant="outline" onClick={() => void copy()}><Copy className="size-4" />Copy</Button><Button asChild><a href={shareLink} target="_blank" rel="noreferrer">Open profile<ExternalLink className="size-4" /></a></Button></div>}{funding.public_share_enabled && !shareLink && <p className="mt-3 text-xs text-muted-foreground">Sharing is on. For security the existing token is not shown again; create a new link if you no longer have it.</p>}</Panel>
  </div>;
}
