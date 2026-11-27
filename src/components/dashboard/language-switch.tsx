import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Languages } from 'lucide-react';
import { readUiLang, UI_LANG_EVENT, UI_LANG_KEY, type UiLang } from '@/lib/i18n/hinglish';
import { createDomTranslator } from '@/lib/i18n/dom';
import { translateUiStrings } from '@/lib/i18n/translate.functions';

let engine: ReturnType<typeof createDomTranslator> | undefined;
let mounts = 0;

export function LanguageSwitch() {
  // Identical server/client initial render; browser state is read after hydration.
  const [lang, setLang] = useState<UiLang>('en');
  const run = useServerFn(translateUiStrings);
  useEffect(() => {
    mounts++;
    engine ??= createDomTranslator(strings => run({ data: { strings } }));
    const sync = () => {
      let value: UiLang = 'en';
      try { value = readUiLang(localStorage.getItem(UI_LANG_KEY)); } catch { /* Optional. */ }
      setLang(value); engine?.setLanguage(value === 'hinglish');
    };
    const onChange = (event: Event) => {
      const value = readUiLang((event as CustomEvent).detail);
      setLang(value); engine?.setLanguage(value === 'hinglish');
    };
    const onStorage = (event: StorageEvent) => { if (event.key === UI_LANG_KEY || event.key === null) sync(); };
    sync();
    window.addEventListener(UI_LANG_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(UI_LANG_EVENT, onChange);
      window.removeEventListener('storage', onStorage);
      if (--mounts === 0) { engine?.dispose(); engine = undefined; }
    };
  }, [run]);
  function toggle() {
    const next: UiLang = lang === 'en' ? 'hinglish' : 'en';
    try { localStorage.setItem(UI_LANG_KEY, next); } catch { /* Still works for this tab. */ }
    window.dispatchEvent(new CustomEvent(UI_LANG_EVENT, { detail: next }));
  }
  return (
    <button type="button" onClick={toggle} data-no-translate translate="no"
      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-semibold text-foreground hover:bg-muted"
      aria-label={lang === 'en' ? 'Switch to Hinglish' : 'Switch to English'}
      aria-pressed={lang === 'hinglish'} title={lang === 'en' ? 'English → Hinglish' : 'Hinglish → English'}>
      <Languages className="h-4 w-4" aria-hidden="true" />
      <span className="hidden 2xl:inline">{lang === 'en' ? 'EN' : 'Hinglish'}</span>
    </button>
  );
}
