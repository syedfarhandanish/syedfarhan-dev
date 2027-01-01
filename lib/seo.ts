import { site } from '@/content/site';
import { services } from '@/content/services';
import type { Project } from '@/content/types';
import { imageUrl } from './image';

/**
 * Structured data (schema.org JSON-LD).
 * A ProfilePage whose main entity is a Person is what Google recommends for
 * personal profile sites, and is what helps it connect searches for the name
 * with this site, GitHub, LinkedIn and Collabs.
 */

const personId = `${site.url}/#person`;
const websiteId = `${site.url}/#website`;

export const profileUrls = site.socials.filter((s) => s.href.startsWith('http') && s.id !== 'whatsapp').map((s) => s.href);

export function siteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': websiteId,
        url: site.url,
        name: site.name,
        alternateName: ['Farhan Danish', site.shortName],
        description: site.seo.description,
        inLanguage: 'en',
        publisher: { '@id': personId },
      },
      {
        '@type': 'ProfilePage',
        '@id': `${site.url}/#profile`,
        url: site.url,
        name: site.seo.title,
        isPartOf: { '@id': websiteId },
        mainEntity: { '@id': personId },
        dateModified: new Date().toISOString(),
      },
      {
        '@type': 'Person',
        '@id': personId,
        name: site.name,
        givenName: 'Farhan',
        alternateName: ['Farhan Danish', 'Syed Farhan', site.shortName],
        url: site.url,
        image: `${site.url}${imageUrl(site.about.photo.src, 1080)}`,
        jobTitle: ['Web Developer', 'Software Developer'],
        description: site.seo.description,
        email: `mailto:${site.email}`,
        homeLocation: { '@type': 'Place', name: site.location },
        address: { '@type': 'PostalAddress', addressLocality: 'Tooq, Mastuj', addressRegion: 'Upper Chitral', addressCountry: 'PK' },
        affiliation: { '@type': 'EducationalOrganization', name: 'Aga Khan Higher Secondary School, Booni' },
        alumniOf: { '@type': 'EducationalOrganization', name: 'Aga Khan Higher Secondary School, Seenlasht' },
        knowsLanguage: ['en', 'ur', 'khw'],
        knowsAbout: ['Software development', 'Web development', 'Next.js', 'TypeScript', 'React', 'Supabase', 'UI/UX design', 'Civic technology'],
        sameAs: profileUrls,
      },
      {
        '@type': 'Organization',
        name: 'Collabs',
        url: 'https://collabs.eu.org',
        founder: { '@id': personId },
      },
    ],
  };
}

const crumbs = (name: string, path: string) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: site.name, item: site.url },
    { '@type': 'ListItem', position: 2, name, item: `${site.url}${path}` },
  ],
});

export function aboutJsonLd(description: string) {
  const url = `${site.url}/about`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      crumbs('About', '/about'),
      { '@type': 'AboutPage', '@id': url, url, name: `About ${site.name}`, description, isPartOf: { '@id': websiteId }, mainEntity: { '@id': personId } },
    ],
  };
}

/** What can be ordered, by whom and where. No prices or ratings: there are none to show. */
export function servicesJsonLd() {
  const url = `${site.url}${services.path}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      crumbs(services.title, services.path),
      {
        '@type': 'Service',
        '@id': `${url}#service`,
        url,
        name: services.title,
        serviceType: 'Web development',
        description: services.description,
        provider: { '@id': personId },
        areaServed: [
          { '@type': 'AdministrativeArea', name: 'Chitral, Khyber Pakhtunkhwa' },
          { '@type': 'Country', name: 'Pakistan' },
        ],
        hasOfferCatalog: {
          '@type': 'OfferCatalog',
          name: 'Web development services',
          itemListElement: site.services.map((s) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: s.title, description: s.detail } })),
        },
      },
    ],
  };
}

export function projectJsonLd(p: Project) {
  const url = `${site.url}/projects/${p.slug}`;
  const live = p.links.find((l) => l.kind === 'live')?.href;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: site.name, item: site.url },
          { '@type': 'ListItem', position: 2, name: 'Work', item: `${site.url}/#work` },
          { '@type': 'ListItem', position: 3, name: p.title, item: url },
        ],
      },
      {
        '@type': live ? 'SoftwareApplication' : 'CreativeWork',
        name: p.title,
        description: p.summary,
        url: live ?? url,
        ...(live ? { applicationCategory: 'WebApplication', operatingSystem: 'Web' } : {}),
        author: { '@type': 'Person', '@id': personId, name: site.name, url: site.url },
        keywords: p.stack.join(', '),
        image: `${url}/opengraph-image`,
        mainEntityOfPage: url,
      },
    ],
  };
}

export const jsonLdString = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');
