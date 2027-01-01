import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { getProject } from '@/content/projects';
import { services } from '@/content/services';
import { getSocial, site } from '@/content/site';
import { jsonLdString, servicesJsonLd } from '@/lib/seo';

export const metadata: Metadata = {
  title: { absolute: `${services.title} | ${site.name}` },
  description: services.description,
  alternates: { canonical: services.path },
  openGraph: { type: 'website', url: `${site.url}${services.path}`, title: services.title, description: services.description, siteName: site.name, images: '/opengraph-image' },
};

export default function WebDeveloperChitral() {
  const whatsapp = getSocial('whatsapp');
  return (
    <article className="pb-24 pt-28 sm:pt-36">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(servicesJsonLd()) }} />

      <header className="shell">
        <h1 className="font-display max-w-[14ch] text-[clamp(2.6rem,7.5vw,5.8rem)] font-semibold leading-[0.95]">{services.title}</h1>
        <p className="mt-7 max-w-[54ch] text-lg leading-relaxed text-ink-2 sm:text-xl">{services.lead}</p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link href="/#contact" className="btn btn-primary">
            Tell me about your project <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
          {whatsapp && (
            <a href={whatsapp.href} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
              Message me on WhatsApp
            </a>
          )}
        </div>
      </header>

      <Part id="work" title="Built for people here">
        <ul className="grid gap-x-8 gap-y-12 sm:grid-cols-2">
          {services.work.map(({ slug, what }) => {
            const p = getProject(slug)!;
            return (
              <li key={slug}>
                <div className={`relative aspect-[40/21] overflow-hidden rounded-2xl ${p.media?.fit === 'logo' ? 'bg-surface' : ''}`}>
                  {p.media && (
                    <Image
                      src={p.media.src}
                      alt={p.media.alt}
                      fill
                      sizes="(min-width: 640px) 540px, 92vw"
                      className={p.media.fit === 'logo' ? 'object-contain p-[14%]' : 'object-cover'}
                    />
                  )}
                </div>
                <h3 className="font-display mt-5 text-2xl font-semibold">{p.title}</h3>
                <p className="mt-2 max-w-[46ch] text-ink-2">{what}</p>
                {p.caseStudy && (
                  <Link href={`/projects/${slug}`} className="text-link mt-3 inline-block">
                    How I built {p.title}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </Part>

      <Part id="services" title="What I can build for you">
        <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
          {site.services.map((s) => (
            <div key={s.title}>
              <dt className="font-display text-2xl font-semibold">{s.title}</dt>
              <dd className="mt-2 max-w-[44ch] text-ink-2">{s.detail}</dd>
            </div>
          ))}
        </dl>
      </Part>

      <Part id="how" title="How it works">
        <ol className="grid gap-8 sm:grid-cols-2">
          {services.steps.map((s, i) => (
            <li key={s.title} className="flex gap-5">
              <span className="font-display text-4xl font-semibold leading-none text-accent" aria-hidden>
                {i + 1}
              </span>
              <div>
                <h3 className="text-lg font-semibold">{s.title}</h3>
                <p className="mt-1 max-w-[42ch] text-ink-2">{s.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </Part>

      <Part id="local" title="Why someone from Chitral">
        <ul className="grid gap-4">
          {services.local.map((l) => (
            <li key={l} className="font-display max-w-[40ch] text-xl font-medium leading-snug sm:text-2xl">
              {l}
            </li>
          ))}
        </ul>
      </Part>

      <Part id="questions" title="Questions people ask">
        <dl className="grid gap-9">
          {services.questions.map((x) => (
            <div key={x.q}>
              <dt className="text-lg font-semibold">{x.q}</dt>
              <dd className="mt-2 max-w-[64ch] leading-relaxed text-ink-2">{x.a}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-12 max-w-[64ch] text-ink-2">
          Want to know who you’d be working with?{' '}
          <Link href="/about" className="text-link">
            Read my story
          </Link>
          .
        </p>
      </Part>
    </article>
  );
}

function Part({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="shell mt-24 sm:mt-32">
      <h2 id={id} className="font-display mb-10 text-[clamp(1.9rem,4vw,3rem)] font-semibold leading-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}
