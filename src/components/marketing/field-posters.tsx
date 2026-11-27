import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Eye, EyeOff, Share2, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Empty, ErrorNote, Field, inputCls, Loading, Panel, Pill } from '@/components/work/common';
import { WhatsAppShareButton } from '@/components/whatsapp-share-button';
import { referralForms, referralLink } from '@/lib/referral';
import { canUploadPosters, posterFooter, type MarketingAccess } from '@/lib/marketing/rules';
import { BUCKET, uploadFile, useSignedUrls, type FieldAsset } from './data';

type Branding = { name: string; mobile: string; code: string; kind: string };
const linkTargets = [...referralForms.map(f => ({ path: f.path, label: f.label })), { path: '/funding-programme', label: 'Business Funding Programme' }, { path: '/prototype-funding', label: 'Prototype Funding' }, { path: '/services', label: 'Services' }];

/** A theme colour from the dashboard palette, as the browser resolves it (canvas needs a real colour). */
function themeColor(cssVar: string, fallback: string): string {
  const host = document.querySelector('.dash-shell') ?? document.body;
  const el = document.createElement('span'); el.style.color = `var(${cssVar})`; host.appendChild(el);
  const c = getComputedStyle(el).color; el.remove(); return c || fallback;
}

/** Draws the master poster with a footer band: name, mobile, referral code and a QR code to the referral link. */
async function brandPoster(url: string, b: Branding, link: string): Promise<Blob> {
  const blob = await (await fetch(url)).blob();
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('The poster picture could not be opened.')); i.src = URL.createObjectURL(blob); });
  const W = img.naturalWidth; const H = img.naturalHeight; const band = Math.round(Math.max(W * 0.17, 170));
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H + band;
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('This browser cannot make the poster.');
  ctx.drawImage(img, 0, 0, W, H); URL.revokeObjectURL(img.src);
  ctx.fillStyle = themeColor('--primary', 'rgb(120,30,40)'); ctx.fillRect(0, H, W, band);
  const QR = await import('qrcode');
  const qrSize = band - Math.round(band * 0.16);
  const qrUrl = await QR.toDataURL(link, { margin: 1, width: qrSize });
  const qr = await new Promise<HTMLImageElement>(res => { const i = new Image(); i.onload = () => res(i); i.src = qrUrl; });
  const pad = Math.round(band * 0.08);
  ctx.fillStyle = 'rgb(255,255,255)'; ctx.fillRect(W - qrSize - pad - 4, H + pad - 4, qrSize + 8, qrSize + 8); // white quiet zone keeps the QR scannable
  ctx.drawImage(qr, W - qrSize - pad, H + pad, qrSize, qrSize);
  const lines = posterFooter(b); const fg = themeColor('--primary-foreground', 'rgb(255,255,255)'); ctx.fillStyle = fg; ctx.textBaseline = 'top';
  const big = Math.round(band * 0.2); const small = Math.round(band * 0.13); let y = H + pad;
  lines.forEach((l, i) => { ctx.font = `${i === 0 ? 700 : 500} ${i === 0 ? big : small}px system-ui, sans-serif`; ctx.fillText(l, pad * 1.5, y, W - qrSize - pad * 4); y += (i === 0 ? big : small) * 1.3; });
  ctx.font = `400 ${Math.round(small * 0.8)}px system-ui, sans-serif`; ctx.fillText('Scan the QR to apply with my referral', pad * 1.5, H + band - pad - small, W - qrSize - pad * 4);
  return new Promise((res, rej) => canvas.toBlob(b2 => (b2 ? res(b2) : rej(new Error('Could not make the poster.'))), 'image/png'));
}

/** Field Marketing hub: download master posters branded with your own name, mobile, referral code and QR. Used in Marketing, CRM and the Volunteer dashboard. */
export function BrandedPosters({ access }: { access?: MarketingAccess | undefined }) {
  const qc = useQueryClient(); const manage = access ? canUploadPosters(access) : false;
  const assets = useQuery({ queryKey: ['mkt', 'posters'], queryFn: async () => { const { data, error } = await supabase.from('mkt_field_assets').select('*').order('created_at', { ascending: false }); if (error) throw error; return data; } });
  const brand = useQuery({ queryKey: ['mkt', 'branding'], queryFn: async () => { const { data, error } = await supabase.rpc('mkt_my_branding'); if (error) throw error; return data as Branding; } });
  const counts = useQuery({ queryKey: ['mkt', 'poster-downloads'], enabled: manage, queryFn: async () => { const { data } = await supabase.from('mkt_poster_downloads').select('asset_id'); const m = new Map<string, number>(); for (const r of data ?? []) m.set(r.asset_id, (m.get(r.asset_id) ?? 0) + 1); return m; } });
  const urls = useSignedUrls((assets.data ?? []).map(a => a.storage_path));
  const [busy, setBusy] = useState<string | null>(null);
  const b = brand.data;
  async function make(a: FieldAsset, share: boolean) {
    const url = urls.data?.get(a.storage_path); if (!url || !b) return; setBusy(a.id);
    try {
      const link = referralLink(window.location.origin, a.link_path, b.code);
      const png = await brandPoster(url, b, link);
      const file = new File([png], `${a.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${b.code || 'riloyd'}.png`, { type: 'image/png' });
      void supabase.from('mkt_poster_downloads').insert({ asset_id: a.id });
      if (share && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: `${a.title} — apply here: ${link}` }); return; }
      const href = URL.createObjectURL(file); const el = document.createElement('a'); el.href = href; el.download = file.name; el.click(); setTimeout(() => URL.revokeObjectURL(href), 5000);
      toast.success('Poster downloaded with your details.');
    } catch (e) { if ((e as Error).name !== 'AbortError') toast.error((e as Error).message); } finally { setBusy(null); }
  }
  const toggle = async (a: FieldAsset) => { const { error } = await supabase.from('mkt_field_assets').update({ active: !a.active }).eq('id', a.id); if (error) toast.error(error.message); else void qc.invalidateQueries({ queryKey: ['mkt', 'posters'] }); };
  const del = async (a: FieldAsset) => { if (!window.confirm('Delete this poster?')) return; await supabase.storage.from(BUCKET).remove([a.storage_path]); const { error } = await supabase.from('mkt_field_assets').delete().eq('id', a.id); if (error) toast.error(error.message); else void qc.invalidateQueries({ queryKey: ['mkt', 'posters'] }); };
  return <div className="grid gap-5">
    {manage && <PosterUpload />}
    <Panel title="Branded posters">
      {brand.error ? <ErrorNote error={brand.error} /> : b && <div className="mb-4 rounded-md border border-border bg-muted/30 p-3 text-sm"><p className="font-semibold">Your poster footer</p>
        {posterFooter(b).length ? <p className="text-muted-foreground">{posterFooter(b).join(' · ')}</p> : <p className="text-muted-foreground">We could not find your name yet.</p>}
        {!b.code && <p className="mt-1 text-xs text-[var(--dash-danger)]">Your referral code is missing, so leads from these posters cannot be credited to you. Ask your manager or Administrator to add it.</p>}</div>}
      {assets.isPending ? <Loading /> : assets.error ? <ErrorNote error={assets.error} /> : !assets.data!.length ? <Empty>No posters yet. The Marketing team uploads them here.</Empty> :
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{assets.data!.map(a => { const url = urls.data?.get(a.storage_path); const link = b ? referralLink(typeof window === 'undefined' ? '' : window.location.origin, a.link_path, b.code) : ''; return <article key={a.id} className={`overflow-hidden rounded-lg border border-border ${a.active ? '' : 'opacity-60'}`}>
          {url ? <img src={url} alt={a.title} className="aspect-square w-full bg-muted object-contain" /> : <div className="aspect-square w-full bg-muted" />}
          <div className="grid gap-2 p-3 text-sm"><div className="flex items-start justify-between gap-2"><div><b>{a.title}</b>{a.programme && <p className="text-xs text-muted-foreground">{a.programme}</p>}</div>{!a.active && <Pill>Hidden</Pill>}</div>
            {manage && <p className="text-xs text-muted-foreground">{counts.data?.get(a.id) ?? 0} downloads · opens {a.link_path}</p>}
            <div className="flex flex-wrap gap-2"><Button size="sm" disabled={!url || !b || busy === a.id} onClick={() => void make(a, false)}><Download className="size-4" />{busy === a.id ? 'Making…' : 'Download with my details'}</Button>
              <Button size="sm" variant="outline" disabled={!url || !b || busy === a.id} onClick={() => void make(a, true)}><Share2 className="size-4" />Share</Button>
              {link && <WhatsAppShareButton text={`${a.title} — RILOYD: ${link}`} />}
              {manage && <><Button size="icon" variant="ghost" aria-label={a.active ? 'Hide' : 'Show'} onClick={() => void toggle(a)}>{a.active ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</Button><Button size="icon" variant="ghost" aria-label="Delete" onClick={() => void del(a)}><Trash2 className="size-4" /></Button></>}</div></div>
        </article>; })}</div>}
    </Panel>
  </div>;
}

function PosterUpload() {
  const qc = useQueryClient(); const [v, setV] = useState({ title: '', programme: '', link_path: '/education-support' }); const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!file) return; setBusy(true); setErr(null);
    try { if (!file.type.startsWith('image/')) throw new Error('Upload a picture (PNG or JPG).'); const path = await uploadFile('posters', file);
      const { error } = await supabase.from('mkt_field_assets').insert({ ...v, storage_path: path }); if (error) throw error;
      toast.success('Poster added. Field staff can download it now.'); setV({ title: '', programme: '', link_path: v.link_path }); setFile(null); void qc.invalidateQueries({ queryKey: ['mkt', 'posters'] }); }
    catch (e2) { setErr(e2); } finally { setBusy(false); }
  }
  return <Panel title="Upload a master poster">
    <form className="grid gap-3 sm:grid-cols-4" onSubmit={e => void save(e)}>
      <Field label="Poster name"><input required className={inputCls} value={v.title} onChange={e => setV({ ...v, title: e.target.value })} placeholder="Young Innovators Scholarship" /></Field>
      <Field label="Programme"><input className={inputCls} value={v.programme} onChange={e => setV({ ...v, programme: e.target.value })} /></Field>
      <Field label="QR opens"><select className={inputCls} value={v.link_path} onChange={e => setV({ ...v, link_path: e.target.value })}>{linkTargets.map(t => <option key={t.path} value={t.path}>{t.label}</option>)}</select></Field>
      <Field label="Picture"><label className="flex h-9 cursor-pointer items-center gap-2 truncate rounded-md border border-dashed border-input px-3 text-sm text-muted-foreground"><Upload className="size-4 shrink-0" />{file ? file.name : 'Choose PNG / JPG'}<input type="file" accept="image/*" className="sr-only" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label></Field>
      <p className="text-xs text-muted-foreground sm:col-span-3">Leave the bottom of the design clean — the person's name, mobile, referral code and QR are added in a band below the picture.</p>
      <Button disabled={busy || !file} className="sm:justify-self-end">{busy ? 'Uploading…' : 'Add poster'}</Button>
      <div className="sm:col-span-4"><ErrorNote error={err} /></div>
    </form>
  </Panel>;
}
