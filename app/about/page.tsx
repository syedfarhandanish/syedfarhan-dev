import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { experience } from '@/content/experience';
import { services } from '@/content/services';
import { site } from '@/content/site';
import { aboutJsonLd, jsonLdString } from '@/lib/seo';

const description =
  'Who is Syed Farhan Danish (SFD)? A Grade 12 student, web developer and founder of Collabs from Tooq, Mastuj, in Upper Chitral, Pakistan. His story, studies, work and contact details.';

export const metadata: Metadata = {
  title: { absolute: `About ${site.name} (${site.shortName}) | Developer from Chitral` },
  description,
  alternates: { canonical: '/about' },
  openGraph: { type: 'profile', url: `${site.url}/about`, title: `About ${site.name}`, description, siteName: site.name, images: '/opengraph-image' },
};

export default function AboutPage() {
  const { about } = site;
  return (
    <article className="pb-24 pt-28 sm:pt-36">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(aboutJsonLd(description)) }} />

      <div className="shell grid gap-12 md:grid-cols-[1fr_300px] md:items-start lg:gap-20">
        <div>
          <h1 className="font-display text-[clamp(2.6rem,7vw,5.2rem)] font-semibold leading-[0.95]">{site.name}</h1>
          <p className="mt-5 text-lg text-ink-2 sm:text-xl">Web developer and student from {site.location}. Most people call me Farhan; online I’m also Farhan Danish or SFD.</p>
          <div className="mt-10 grid max-w-[64ch] gap-5 text-lg leading-relaxed text-ink-2">
            {about.paragraphs.map((p) => (
              <p key={p.slice(0, 24)}>{p}</p>
            ))}
          </div>
        </div>
        <figure className="relative aspect-[4/5] w-full max-w-[300px] overflow-hidden rounded-[10rem_10rem_1rem_1rem] md:mt-3">
          <Image src={about.photo.src} alt={`${site.name}, web developer from Upper Chitral, Pakistan`} fill priority sizes="300px" className="object-cover" />
        </figure>
      </div>

      <section aria-labelledby="facts" className="shell mt-20">
        <h2 id="facts" className="sr-only">
          At a glance
        </h2>
        <dl className="grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {about.facts.map((f) => (
            <div key={f.label}>
              <dt className="text-sm text-ink-3">{f.label}</dt>
              <dd className="mt-1">{f.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="timeline" className="shell mt-24">
        <h2 id="timeline" className="font-display mb-10 text-[clamp(1.9rem,4vw,3rem)] font-semibold">
          The way here
        </h2>
        <ol className="grid gap-9">
          {experience.map((e) => (
            <li key={e.id} className="grid gap-1 sm:grid-cols-[11rem_1fr] sm:gap-6">
              <p className="text-ink-3">{e.period}</p>
              <div>
                <h3 className="text-lg font-semibold">{e.role}</h3>
                <p className="text-ink-2">{e.organization}</p>
                <p className="mt-2 max-w-[62ch] text-ink-2">{e.summary}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="next" className="shell mt-24">
        <h2 id="next" className="font-display mb-8 text-[clamp(1.9rem,4vw,3rem)] font-semibold">
          Work with me
        </h2>
        <div className="flex flex-wrap gap-3">
          <Link href={services.path} className="btn btn-primary">
            What I can build for you
          </Link>
          <Link href="/#work" className="btn btn-ghost">
            See my projects
          </Link>
          <a href={site.resume.href} target="_blank" rel="noopener" className="btn btn-ghost">
            Open my CV
          </a>
        </div>
      </section>
    </article>
  );
}
