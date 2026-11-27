import { useEffect, useRef, useState } from "react";
import { Eraser, PenLine, Save, Stamp, Type, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DocumentContact } from "@/lib/documents/letterhead";
import { emptySignature, readSignatureImage, saveMySignature, type SignatureProfile } from "@/lib/letter-gard/signature";

const fonts = [
  ["Brush Script MT", "Classic"],
  ["Segoe Script", "Modern"],
  ["Times New Roman", "Formal italic"],
] as const;

function typedImage(name: string, font: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 600; canvas.height = 170;
  const ctx = canvas.getContext("2d");
  if (!ctx || !name.trim()) return "";
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#172554";
  ctx.font = `${font === "Times New Roman" ? "italic " : ""}64px "${font}", cursive`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(name.trim(), 300, 85, 550);
  return canvas.toDataURL("image/png");
}

function DrawPad({ onChange }: { onChange: (image: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = ref.current; if (!canvas) return [0, 0] as const; const box = canvas.getBoundingClientRect();
    return [(event.clientX - box.left) * canvas.width / box.width, (event.clientY - box.top) * canvas.height / box.height] as const;
  };
  const clear = () => {
    const canvas = ref.current; const ctx = canvas?.getContext("2d");
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    onChange("");
  };
  return <div>
    <canvas ref={ref} width={600} height={170} aria-label="Draw signature" className="h-32 w-full touch-none rounded-md border border-input bg-background"
      onPointerDown={(event) => { const canvas = ref.current; const ctx = canvas?.getContext("2d"); if (!canvas || !ctx) return; drawing.current = true; const [x,y] = point(event); ctx.beginPath(); ctx.moveTo(x,y); canvas.setPointerCapture(event.pointerId); }}
      onPointerMove={(event) => { if (!drawing.current) return; const ctx = ref.current?.getContext("2d"); if (!ctx) return; const [x,y] = point(event); ctx.lineWidth=3; ctx.lineCap="round"; ctx.strokeStyle="#172554"; ctx.lineTo(x,y); ctx.stroke(); }}
      onPointerUp={() => { if (!drawing.current) return; drawing.current=false; onChange(ref.current?.toDataURL("image/png") ?? ""); }}
      onPointerCancel={() => { drawing.current=false; }}
    />
    <Button type="button" variant="ghost" size="sm" onClick={clear}><Eraser className="size-4" />Clear</Button>
  </div>;
}

export function SignatureEditor({ contactName, value, onChange }: { contactName: string; value: SignatureProfile; onChange: (value: SignatureProfile) => void }) {
  const [mode, setMode] = useState<"typed" | "drawn" | "upload">("typed");
  const [font, setFont] = useState<string>(fonts[0][0]);
  const changeRef = useRef(onChange); changeRef.current = onChange;
  useEffect(() => {
    if (mode === "typed" && value.signature_text.trim()) changeRef.current({ ...value, signature_image: typedImage(value.signature_text, font) });
    // Typed generation is intentionally driven only by name/font/mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.signature_text, font, mode]);
  const upload = async (file: File | undefined, stamp = false) => {
    if (!file) return;
    try {
      const image = await readSignatureImage(file, stamp ? 500 : 600, stamp ? 500 : 170);
      onChange(stamp ? { ...value, stamp_image: image } : { ...value, signature_image: image });
    } catch (error) { toast.error(error instanceof Error ? error.message : "Image could not be read"); }
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Signature method">
      {([["typed",Type,"Type e-sign"],["drawn",PenLine,"Draw"],["upload",Upload,"Upload"]] as const).map(([key,Icon,label]) => <Button key={key} type="button" size="sm" variant={mode===key?"default":"outline"} onClick={() => { setMode(key); if (key === "upload") onChange({ ...value, signature_image: "" }); }}><Icon className="size-4" />{label}</Button>)}
    </div>
    {mode === "typed" && <div className="grid gap-3 sm:grid-cols-2">
      <div><Label htmlFor="signature-name">Name for digital signature</Label><Input id="signature-name" value={value.signature_text} onChange={(e) => onChange({ ...value, signature_text: e.target.value.slice(0,120) })} placeholder={contactName} required /></div>
      <div><Label htmlFor="signature-font">E-sign style</Label><select id="signature-font" className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm" value={font} onChange={(e) => setFont(e.target.value)}>{fonts.map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select></div>
    </div>}
    {mode === "drawn" && <DrawPad onChange={(signature_image) => onChange({ ...value, signature_image })} />}
    {mode === "upload" && <div><Label htmlFor="signature-upload">Upload signature</Label><Input id="signature-upload" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void upload(e.target.files?.[0])} /></div>}
    {value.signature_image && <img src={value.signature_image} alt="Selected signature" className="h-20 max-w-full rounded-md border border-border bg-background object-contain p-2" />}
    <div className="rounded-lg border border-border p-3">
      <Label htmlFor="stamp-upload" className="flex items-center gap-2"><Stamp className="size-4" />Company stamp (optional)</Label>
      <Input id="stamp-upload" className="mt-2" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void upload(e.target.files?.[0], true)} />
      {value.stamp_image && <div className="mt-2 flex items-center gap-3"><img src={value.stamp_image} alt="Selected company stamp" className="h-24 w-24 rounded border border-border bg-background object-contain p-1" /><Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...value, stamp_image: "" })}>Remove stamp</Button></div>}
    </div>
  </div>;
}

export function SignatureStudio({ contact, initial, onSaved }: { contact: DocumentContact; initial?: SignatureProfile | null; onSaved: () => void }) {
  const [value, setValue] = useState<SignatureProfile>(initial ?? emptySignature(contact.name));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!value.signature_text.trim() && !value.signature_image) { toast.error("Type, draw or upload your signature first"); return; }
    setBusy(true);
    try { await saveMySignature(value); toast.success("Signature and stamp saved"); onSaved(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Signature could not be saved"); }
    finally { setBusy(false); }
  };
  return <section className="max-w-3xl space-y-4 rounded-lg border border-border p-4">
    <div><h3 className="font-semibold">My signature & stamp</h3><p className="text-sm text-muted-foreground">Save once and reuse while approving letters. Your name, email and phone come from your staff profile.</p></div>
    <SignatureEditor contactName={contact.name} value={value} onChange={setValue} />
    <Button disabled={busy} onClick={() => void save()}><Save className="size-4" />{busy ? "Saving…" : "Save signature & stamp"}</Button>
  </section>;
}
