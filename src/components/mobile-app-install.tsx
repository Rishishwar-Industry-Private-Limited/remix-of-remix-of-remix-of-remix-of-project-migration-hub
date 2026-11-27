import { useEffect, useState } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { Check, Copy, Download, Share2, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { APP_WELCOME_KEY, INSTALL_DISMISSED_KEY, INSTALL_REFERRAL_KEY, installReferralUrl, mobileInstallPlatform, showMobileInstall } from '@/lib/mobile-app';
import { whatsappShareUrl } from '@/lib/share/whatsapp';

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
function isInstallEvent(event: Event): event is InstallEvent {
  return 'prompt' in event && typeof event.prompt === 'function' && 'userChoice' in event;
}
function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true);
}

/** Manifest-only install: never registers an app-shell worker and never asks for contacts. */
export function MobileAppInstall() {
  const address = useRouterState({ select: s => s.location.href });
  const [offer, setOffer] = useState(false);
  const [dialog, setDialog] = useState<'instructions' | 'welcome' | null>(null);
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [platform, setPlatform] = useState<'ios' | 'android' | 'other'>('other');
  const [referral, setReferral] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    const origin = window.location.origin;
    const incoming = installReferralUrl(window.location.href, origin);
    try {
      // First referral wins for this installation, unlike ordinary per-tab form attribution.
      const remembered = installReferralUrl(localStorage.getItem(INSTALL_REFERRAL_KEY) ?? '', origin);
      if (!remembered && incoming) localStorage.setItem(INSTALL_REFERRAL_KEY, incoming);
      setReferral(remembered || incoming);
    } catch { setReferral(incoming); }
  }, [address]);

  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 767px)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    setPlatform(mobileInstallPlatform(navigator.userAgent, navigator.maxTouchPoints));
    setStandalone(isStandalone());
    let dismissed = false;
    try { dismissed = sessionStorage.getItem(INSTALL_DISMISSED_KEY) === '1'; } catch { /* Storage can be blocked. */ }
    setOffer(showMobileInstall(mobile, isStandalone(), dismissed, window.location.pathname));
    if (isStandalone()) {
      try { if (localStorage.getItem(APP_WELCOME_KEY) !== '1') setDialog('welcome'); } catch { setDialog('welcome'); }
    }
    const beforeInstall = (event: Event) => {
      if (!isInstallEvent(event)) return;
      event.preventDefault(); setInstallEvent(event);
    };
    const installed = () => { setInstallEvent(null); setOffer(false); setStandalone(true); setDialog('welcome'); };
    window.addEventListener('beforeinstallprompt', beforeInstall);
    window.addEventListener('appinstalled', installed);
    return () => { window.removeEventListener('beforeinstallprompt', beforeInstall); window.removeEventListener('appinstalled', installed); };
  }, []);

  const path = useRouterState({ select: s => s.location.pathname });
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 767px)').matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    let dismissed = false;
    try { dismissed = sessionStorage.getItem(INSTALL_DISMISSED_KEY) === '1'; } catch { /* Storage can be blocked. */ }
    setOffer(showMobileInstall(mobile, isStandalone(), dismissed, path));
  }, [path]);

  function dismiss() {
    setOffer(false);
    try { sessionStorage.setItem(INSTALL_DISMISSED_KEY, '1'); } catch { /* Still dismiss this view. */ }
  }
  function closeDialog() {
    if (dialog === 'welcome') {
      try { localStorage.setItem(APP_WELCOME_KEY, '1'); } catch { /* Optional acknowledgement. */ }
    }
    setDialog(null); setStatus('');
  }
  async function install() {
    setStatus('');
    if (!installEvent) { setDialog('instructions'); return; }
    setBusy(true);
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === 'accepted') setOffer(false);
      else dismiss();
      setInstallEvent(null);
    } catch { setStatus('इंस्टॉल विकल्प अभी उपलब्ध नहीं है। ब्राउज़र मेनू से होम स्क्रीन पर जोड़ें।'); setDialog('instructions'); }
    finally { setBusy(false); }
  }
  async function share() {
    if (!referral) return;
    try {
      if (navigator.share) await navigator.share({ title: 'RILOYD', text: 'RILOYD से जुड़ें', url: referral });
      else { await navigator.clipboard.writeText(referral); setStatus('रेफ़रल लिंक कॉपी हो गया।'); }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setStatus('साझा नहीं हो पाया। नीचे दिया लिंक कॉपी करें।');
    }
  }

  return <>
    {standalone && dialog === null && <div className="dash-shell fixed bottom-3 right-3 z-40"><Button variant="outline" size="icon" aria-label="रेफ़रल लिंक और सूचनाएँ" title="रेफ़रल लिंक और सूचनाएँ" onClick={() => setDialog('welcome')}><Share2 /></Button></div>}
    {offer && <aside aria-label="RILOYD ऐप इंस्टॉल करें" className="dash-shell fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-md items-center gap-3 rounded-md border border-border bg-background p-3 text-foreground shadow-lg">
      <img src="/app-icon-192.png" alt="" className="size-10 shrink-0 rounded-md" width={40} height={40} />
      <div className="min-w-0 flex-1"><p className="text-xs font-semibold sm:text-sm">RILOYD मोबाइल ऐप</p><p className="text-xs text-muted-foreground">होम स्क्रीन पर जोड़ें</p></div>
      <Button size="sm" disabled={busy} onClick={() => void install()}><Download />इंस्टॉल</Button>
      <Button size="icon" variant="ghost" aria-label="अभी नहीं" title="अभी नहीं" onClick={dismiss}><X /></Button>
    </aside>}
    <Dialog open={dialog !== null} onOpenChange={open => { if (!open) closeDialog(); }}>
      <DialogContent className="dash-shell max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-md bg-background text-foreground sm:max-w-md">
        <DialogHeader><DialogTitle className="flex items-center gap-2">{dialog === 'welcome' ? <Check className="size-5 text-primary" /> : <Smartphone className="size-5 text-primary" />}{dialog === 'welcome' ? 'RILOYD में स्वागत है' : 'RILOYD इंस्टॉल करें'}</DialogTitle><DialogDescription>{dialog === 'welcome' ? 'ऐप आपके संपर्क नहीं माँगता। नीचे से अपना रेफ़रल लिंक साझा करें।' : 'ऐप आपके फोन की होम स्क्रीन से खुलेगा। इंटरनेट कनेक्शन आवश्यक है।'}</DialogDescription></DialogHeader>
        {dialog === 'instructions' && <ol className="list-decimal space-y-3 pl-5 text-sm">
          {platform === 'ios' ? <><li>यह पन्ना Safari में खोलें और शेयर बटन दबाएँ।</li><li>“Add to Home Screen” चुनें, फिर “Add” दबाएँ।</li></> : <><li>यह पन्ना Chrome में खोलें और ⋮ मेनू दबाएँ।</li><li>“Install app” या “Add to Home screen” चुनें और पुष्टि करें।</li></>}
          <li>होम स्क्रीन पर RILOYD आइकन से ऐप खोलें।</li>
        </ol>}
        {dialog === 'welcome' && referral && <div className="grid gap-3">
          <label className="grid gap-1.5 text-sm font-medium">आपका मूल रेफ़रल लिंक<input aria-label="मूल रेफ़रल लिंक" readOnly value={referral} className="h-10 min-w-0 rounded-md border border-input bg-background px-3 text-sm" /></label>
          <div className="flex flex-wrap gap-2"><Button onClick={() => void share()}><Share2 />लिंक साझा करें</Button><Button asChild variant="outline"><a href={whatsappShareUrl(`RILOYD से जुड़ें: ${referral}`)} target="_blank" rel="noopener noreferrer">WhatsApp</a></Button><Button size="icon" variant="outline" aria-label="रेफ़रल लिंक कॉपी करें" title="रेफ़रल लिंक कॉपी करें" onClick={() => void navigator.clipboard.writeText(referral).then(() => setStatus('रेफ़रल लिंक कॉपी हो गया।')).catch(() => setStatus('लिंक चुनकर कॉपी करें।'))}><Copy /></Button></div>
        </div>}
        {dialog === 'welcome' && <p className="rounded-md border border-border p-3 text-sm">नई लीड, ज़रूरी टिकट और दूसरी सूचनाएँ फ़ोन पर पाने के लिए लॉगिन के बाद ऊपर 🔔 घंटी खोलें और “Phone notifications” चालू करें।</p>}
        {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
        <Button variant="outline" onClick={closeDialog}>{dialog === 'welcome' ? 'ऐप खोलें' : 'ठीक है'}</Button>
      </DialogContent>
    </Dialog>
  </>;
}