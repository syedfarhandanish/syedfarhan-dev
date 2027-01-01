import Film from '@/components/film/Film';
import Hero from '@/components/home/Hero';
import About from '@/components/home/About';
import Work from '@/components/home/Work';
import Lab from '@/components/home/Lab';
import Skills from '@/components/home/Skills';
import Journey from '@/components/home/Journey';
import Contact from '@/components/home/Contact';

export default function Home() {
  return (
    <>
      {/* The film plays on capable devices; everyone else gets the still hero (see lib/film.ts). */}
      <Film />
      <div className="still-hero">
        <Hero />
      </div>
      <About />
      <Work />
      <Lab />
      <Skills />
      <Journey />
      <Contact />
    </>
  );
}
