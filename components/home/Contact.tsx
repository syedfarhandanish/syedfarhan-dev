import { Mail, MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { services } from '@/content/services';
import { site } from '@/content/site';
import { GithubIcon, LinkedinIcon } from '@/components/ui/BrandIcons';
import ContactForm from './ContactForm';

const icons = {
  github: <GithubIcon className="h-5 w-5" />,
  linkedin: <LinkedinIcon className="h-5 w-5" />,
  email: <Mail className="h-5 w-5" aria-hidden />,
  whatsapp: <MessageCircle className="h-5 w-5" aria-hidden />,
};

export default function Contact() {
  return (
    <section id="contact" aria-labelledby="contact-title" className="section contact">
      <div className="shell">
        <h2 id="contact-title" className="title">
          Write me a letter
        </h2>
        <p className="lead">
          {site.availability.detail} Need a website?{' '}
          <Link href={services.path} className="text-link">
            See what I can build for you
          </Link>
          .
        </p>
        <ContactForm />
        <ul className="contact-links" aria-label="Other ways to reach me">
          {site.socials.map((s) => (
            <li key={s.id}>
              <a href={s.href} target={s.href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" aria-label={`${s.label}: ${s.handle}`}>
                {icons[s.id]}
                <span>{s.label}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
