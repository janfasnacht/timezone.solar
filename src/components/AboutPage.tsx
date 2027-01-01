import { Button, TextLink } from '@/components/ui/Button'
import { SunDialLogo } from '@/components/SunDialLogo'
import { ABOUT_EXAMPLES } from '@/lib/aboutExamples'
import { navigate } from '@/lib/navigate'

interface AboutPageProps {
  onRunQuery: (query: string) => void
}

/**
 * Laid out on the landing screen's grid — same top offset, same 520px column,
 * same centered logo — so nothing moves when you arrive here from there.
 */
export function AboutPage({ onRunQuery }: AboutPageProps) {
  const runQuery = (query: string) => {
    navigate(`/?q=${encodeURIComponent(query)}`)
    onRunQuery(query)
  }

  return (
    <div className="mx-auto flex w-full max-w-[520px] flex-col items-center px-4 pt-[5vh] pb-10 text-center md:px-8 md:pt-[22vh]">
      <SunDialLogo onClick={() => navigate('/')} />

      <p className="mt-5 text-[0.85rem] leading-relaxed text-muted-foreground">
        timezone.solar converts times between places.
      </p>

      <div className="mt-7 flex flex-col gap-4 md:gap-2.5">
        {ABOUT_EXAMPLES.map((row) => (
          <div key={row[0]} className="flex flex-wrap justify-center gap-1.5">
            {row.map((query) => (
              <Button
                key={query}
                onClick={() => runQuery(query)}
                className="rounded-lg border border-border bg-surface px-2.5 py-1 pointer-coarse:min-h-11 font-mono text-[0.75rem] text-muted-foreground transition-colors hover:border-accent/40 hover:text-foreground"
              >
                {query}
              </Button>
            ))}
          </div>
        ))}
      </div>

      <p className="mt-10 text-[0.7rem] leading-relaxed text-muted-foreground/60">
        The source is on{' '}
        <TextLink href="https://github.com/janfasnacht/timezone.solar">
          GitHub
        </TextLink>
        . Places from{' '}
        <TextLink href="https://www.geonames.org">
          GeoNames
        </TextLink>{' '}
        (
        <TextLink href="https://creativecommons.org/licenses/by/4.0/">
          CC BY 4.0
        </TextLink>
        ), timezone boundaries ©{' '}
        <TextLink href="https://www.openstreetmap.org/copyright">
          OpenStreetMap contributors
        </TextLink>
        .
      </p>
    </div>
  )
}
