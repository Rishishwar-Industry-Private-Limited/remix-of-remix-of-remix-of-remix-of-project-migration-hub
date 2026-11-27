import { useEffect, useState } from 'react';
import { Scan } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { DASH_DENSITY_KEY, dashDensities, dashDensityLabels, readDashDensity, type DashDensity } from '@/lib/dash-density';

/** Root-level scale keeps portalled menus and dialogs in the same coordinate space. */
export function DashboardDensityPicker() {
  const [density, setDensity] = useState<DashDensity>('85');
  useEffect(() => {
    const sync = () => {
      let value: DashDensity = '85';
      try { value = readDashDensity(window.localStorage.getItem(DASH_DENSITY_KEY)); } catch { /* Storage is optional. */ }
      setDensity(value);
      document.documentElement.dataset['dashDensity'] = value;
    };
    sync();
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('storage', sync);
      delete document.documentElement.dataset['dashDensity'];
    };
  }, []);
  const choose = (value: string) => {
    const next = readDashDensity(value);
    setDensity(next);
    document.documentElement.dataset['dashDensity'] = next;
    try { window.localStorage.setItem(DASH_DENSITY_KEY, next); } catch { /* Keep the current choice without storage. */ }
  };
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="outline" size="sm" className="hidden h-9 gap-1.5 px-2.5 text-xs lg:inline-flex" aria-label="Dashboard zoom" title={`Dashboard zoom: ${density}%`}>
        <Scan className="size-4" aria-hidden="true" /><span>{density}%</span>
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuRadioGroup value={density} onValueChange={choose}>
        {dashDensities.map(value => <DropdownMenuRadioItem key={value} value={value}>{dashDensityLabels[value]}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>;
}