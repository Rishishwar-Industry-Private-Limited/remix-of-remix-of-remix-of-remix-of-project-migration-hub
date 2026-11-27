import { helpScreenshot } from '@/lib/help/screenshots';

/** The article's screenshot, if it has one: click to open full size in a new tab. */
export function HelpScreenshot({ slug, title }: { slug: string; title: string }) {
  const src = helpScreenshot(slug);
  if (!src) return null;
  return <figure className="mt-6">
    <a href={src} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-border bg-muted shadow-sm transition hover:border-primary">
      <img src={src} alt={`Screenshot: ${title}`} loading="lazy" width={1280} height={820} className="h-auto w-full" />
    </a>
    <figcaption className="mt-2 text-xs text-muted-foreground">How this screen looks. Click the picture to open it full size.</figcaption>
  </figure>;
}
