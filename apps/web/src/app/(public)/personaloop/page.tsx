import '@/styles/personaloop.css';
import { type Metadata } from 'next';
import { Faq } from '@/components/blocks/blocks';
import { EarlyAccessForm, PrefillLink } from '@/components/labs/personaloop-form';
import { EvaluationBars, HeroSimulation, PersonaProfile, RoleplayMockup, UsabilityMockup } from '@/components/labs/personaloop-visuals';
import { Accent } from '@/components/site/accent';
import { getSite } from '@/lib/cms';
import { buildMetadata } from '@/lib/seo';

export const revalidate = 3600;

const TITLE = 'PersonaLoop — Create personas. Simulate people. Understand behavior.';
const DESCRIPTION =
  'PersonaLoop by Cozomia is an AI-powered roleplay and synthetic user research platform: reusable personas, behavioral roleplay and early usability exploration in one place. Join the early-access list.';

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  const meta = buildMetadata({ site, title: 'PersonaLoop', seoTitle: TITLE, seoDescription: DESCRIPTION, path: '/personaloop', generatedImage: '/og/labs/personaloop' });
  return { ...meta, openGraph: { ...meta.openGraph, locale: 'en_US' } };
}

const PROBLEMS = [
  {
    n: '01',
    title: 'Recruiting takes weeks.',
    text: 'Finding the right participants, scheduling sessions and paying incentives slows every round of research — usually right when an early prototype needs feedback most.',
  },
  {
    n: '02',
    title: 'Segments are hard to test consistently.',
    text: 'A first-time user, an expert and someone with low digital confidence rarely appear in the same study. Repeating the same scenario with all of them is harder still.',
  },
  {
    n: '03',
    title: 'Roleplay does not scale.',
    text: 'Practising a difficult conversation needs a partner, a scenario and an observer. Trainers run out of time long before learners run out of things to practise.',
  },
  {
    n: '04',
    title: 'Feedback is late and hard to compare.',
    text: 'Notes from interviews and training sessions live in different formats. It is difficult to see what changed, for whom, and why.',
  },
];

const STEPS = [
  { title: 'Build your persona.', text: 'Describe a person — or start from a template — and shape their motivations, habits and constraints.' },
  { title: 'Choose a scenario.', text: 'A sales call, a job interview, a checkout flow or a research task. Set the goal and the difficulty.' },
  { title: 'Run your simulation.', text: 'Talk with the persona, or let several personas attempt the same task on your product.' },
  { title: 'Analyze the results.', text: 'Read findings and scores that point back to the moment in the session they came from.' },
];

const USE_CASES = [
  { group: 'Product & research', items: [
    { title: 'UX research', text: 'Rehearse interview guides and explore hypotheses before recruiting participants.' },
    { title: 'Usability testing', text: 'Walk different personas through a flow and surface likely friction early.' },
    { title: 'Product design', text: 'Compare how two versions of a screen might land with different segments.' },
    { title: 'Behavioral research', text: 'Design scenarios and observe how persona traits change responses.' },
  ] },
  { group: 'Training & education', items: [
    { title: 'Sales training', text: 'Practise discovery calls and objection handling with demanding buyers.' },
    { title: 'Customer experience', text: 'Train teams on complaints, escalations and difficult service moments.' },
    { title: 'Communication training', text: 'Rehearse feedback conversations, negotiation and conflict resolution.' },
    { title: 'Education', text: 'Give students repeatable simulations with personal, structured feedback.' },
  ] },
];

const WHY = [
  { title: 'Reusable personas', text: 'Build a persona once and use it in a training scenario today and a usability study tomorrow.' },
  { title: 'Behavioral consistency', text: 'Each persona keeps the same traits, knowledge and limits across sessions — no drifting characters.' },
  { title: 'Multiple AI models', text: 'The simulation layer is model-agnostic, so scenarios can run on the model that suits them.' },
  { title: 'Custom scenario builder', text: 'Write your own goals, context and success criteria instead of picking from a fixed list.' },
  { title: 'Evidence-based evaluation', text: 'Every score and finding links to the exact turn, step or screen it is based on.' },
  { title: 'Synthetic and human workflows', text: 'Explore with synthetic personas first, then take the open questions to real participants.' },
];

const FAQ = [
  {
    question: 'What is a synthetic user?',
    answer:
      'A synthetic user is an AI-driven persona with a defined background, goals, habits and limitations. In PersonaLoop it can talk with you in a roleplay or attempt tasks on a product, behaving according to its profile. It is a simulation of how such a person might act — not a real person.',
  },
  {
    question: 'How is PersonaLoop different from an AI chatbot?',
    answer:
      'A chatbot answers questions. A PersonaLoop persona plays a specific person with a coherent profile and keeps it across the whole session, inside a scenario with a goal and success criteria. Sessions end with a structured evaluation instead of just a transcript.',
  },
  {
    question: 'Can I create my own personas?',
    answer:
      'Yes. Creating, editing, duplicating and reusing personas is the core of the planned Persona Engine. You will be able to build them manually or with AI assistance.',
  },
  {
    question: 'Can I test my website?',
    answer:
      'The Synthetic User Testing Studio is being designed to accept inputs such as website URLs, screenshots, prototypes and user flows. Which inputs are available first will be decided with early-access participants.',
  },
  {
    question: 'Can I use personas in roleplay training?',
    answer:
      'Yes. The same personas can be used in the Roleplay Studio for scenarios such as sales conversations, interviews, negotiations and customer service — with evaluation and personal feedback after each session.',
  },
  {
    question: 'Does synthetic testing replace real user research?',
    answer:
      'No. Synthetic sessions are useful for exploring ideas, preparing studies and generating hypotheses quickly, but they do not replace research with real people and do not produce statistically valid results. PersonaLoop labels simulated findings clearly so they can be validated with real participants.',
  },
  {
    question: 'When will PersonaLoop be available?',
    answer:
      'PersonaLoop is in early development. We are inviting a first group of early-access participants to shape the first studio. Join the list and we will contact you when testing opens — there is no fixed public launch date yet.',
  },
];

/**
 * PersonaLoop landing page (ADR-050): an international (English) Labs product page built in code,
 * in the site's design system, with the site header and footer. The early-access form posts to
 * /public/forms/personaloop/early-access (stored as form submissions + CRM leads).
 */
export default function PersonaLoopPage() {
  return (
    <article lang="en" className="pl-page">
      {/* 1 — Hero */}
      <header className="cz-hero pl-hero">
        <div className="cz-container">
          <div className="cz-grid cz-grid--loose items-center">
            <div className="lg:col-span-6">
              <div className="cz-hero-eyebrow" data-reveal>
                <span className="cz-dot-red" />
                <span className="cz-label">PersonaLoop · Cozomia Labs · Early access</span>
              </div>
              <h1 className="cz-h1" data-reveal style={{ ['--d' as string]: '.08s' }}>
                <Accent text="What if you could test your ideas with *people who don’t exist?*" />
              </h1>
              <p className="cz-lead mt-6" data-reveal style={{ ['--d' as string]: '.16s' }}>
                Create AI-powered personas, simulate human interactions, and discover how people might respond before going live.
              </p>
              <ul className="pl-studios-inline" data-reveal style={{ ['--d' as string]: '.22s' }} aria-label="Two studios">
                <li>
                  <span className="pl-dot pl-dot--ink" aria-hidden="true" /> Roleplay Studio
                </li>
                <li>
                  <span className="pl-dot pl-dot--red" aria-hidden="true" /> Synthetic User Testing Studio
                </li>
              </ul>
              <div className="mt-9 flex flex-wrap gap-3" data-reveal style={{ ['--d' as string]: '.28s' }}>
                <a href="#early-access" className="cz-btn cz-btn--red" data-track="cta" data-track-label="PersonaLoop · hero · Get Early Access">
                  Get Early Access
                </a>
                <a href="#platform" className="cz-btn cz-btn--ghost" data-track="cta" data-track-label="PersonaLoop · hero · Explore the Platform">
                  Explore the Platform
                </a>
              </div>
            </div>
            <div className="lg:col-span-6" data-reveal style={{ ['--d' as string]: '.2s' }}>
              <HeroSimulation />
            </div>
          </div>
        </div>
      </header>

      {/* 2 — The problem */}
      <section className="cz-section" aria-labelledby="pl-problem">
        <div className="cz-container">
          <SecHead n="01" label="The problem" />
          <div className="cz-grid cz-grid--loose">
            <h2 id="pl-problem" className="cz-h2 lg:col-span-6" data-reveal>
              <Accent text="Understanding people shouldn’t be the *hardest part* of building products." />
            </h2>
            <p className="cz-lead lg:col-span-5 lg:col-start-8" data-reveal style={{ ['--d' as string]: '.1s' }}>
              Product teams and trainers face the same bottleneck: they need to see how different people react, and they need it sooner than real-world sessions allow.
            </p>
          </div>
          <ol className="pl-problems" role="list">
            {PROBLEMS.map((p, i) => (
              <li key={p.n} data-reveal style={{ ['--d' as string]: `${i * 0.06}s` }}>
                <span className="cz-label cz-accent">{p.n}</span>
                <h3 className="cz-h4 mt-4">{p.title}</h3>
                <p className="cz-muted mt-3">{p.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 3 — Two studios */}
      <section id="platform" className="cz-section cz-section--wash" aria-labelledby="pl-studios">
        <div className="cz-container">
          <SecHead n="02" label="The platform" />
          <h2 id="pl-studios" className="cz-h2 max-w-[18em]" data-reveal>
            <Accent text="One platform. *Two ways* to simulate people." />
          </h2>
          <p className="cz-lead mt-6 max-w-[38em]" data-reveal>
            Both studios run on the same Persona Engine, Simulation Engine and Evaluation Engine — so a persona you create once works in either.
          </p>

          <div className="pl-studio">
            <div className="pl-studio__copy" data-reveal>
              <p className="pl-kicker">
                <span className="pl-dot pl-dot--ink" aria-hidden="true" /> Roleplay Studio
              </p>
              <h3 className="cz-h3 mt-4">Practice real-world interactions with AI-powered characters.</h3>
              <p className="cz-muted mt-4">
                Pick a persona and a scenario — a renewal negotiation, a job interview, an upset customer — and hold the conversation. Set the difficulty, then get a structured evaluation and personal feedback grounded in the transcript.
              </p>
              <ul className="pl-list mt-6">
                <li>Scenario builder and ready-made templates</li>
                <li>Difficulty settings and custom personas</li>
                <li>Text conversations today; voice is planned</li>
                <li>Transcripts, evaluation and performance reports</li>
              </ul>
              <PrefillLink useCase="Roleplay and Professional Training" className="cz-link-arrow mt-7" trackLabel="PersonaLoop · interest · Roleplay Studio">
                Get early access to Roleplay Studio
              </PrefillLink>
            </div>
            <div data-reveal style={{ ['--d' as string]: '.1s' }}>
              <RoleplayMockup />
            </div>
          </div>

          <div className="pl-studio pl-studio--flip">
            <div className="pl-studio__copy" data-reveal>
              <p className="pl-kicker">
                <span className="pl-dot pl-dot--red" aria-hidden="true" /> Synthetic User Testing Studio
              </p>
              <h3 className="cz-h3 mt-4">Explore how different users experience your product.</h3>
              <p className="cz-muted mt-4">
                Give the studio a prototype, screenshots, a URL or a flow, choose the personas and the task, and watch where each of them hesitates, misreads or gives up — with every observation tied to the step it came from.
              </p>
              <ul className="pl-list mt-6">
                <li>Task completion and navigation analysis</li>
                <li>Comprehension and friction points per persona</li>
                <li>Accessibility observations and comparisons</li>
                <li>Recommendations to validate with real users</li>
              </ul>
              <PrefillLink useCase="UX Research and Usability Testing" className="cz-link-arrow mt-7" trackLabel="PersonaLoop · interest · Synthetic User Testing">
                Get early access to Synthetic User Testing
              </PrefillLink>
            </div>
            <div data-reveal style={{ ['--d' as string]: '.1s' }}>
              <UsabilityMockup />
            </div>
          </div>
        </div>
      </section>

      {/* 4 — Persona engine */}
      <section className="cz-section cz-section--dark pl-engine" aria-labelledby="pl-persona">
        <div className="cz-container">
          <SecHead n="03" label="Persona Engine" dark />
          <div className="cz-grid cz-grid--loose items-start">
            <div className="lg:col-span-5">
              <h2 id="pl-persona" className="cz-h2" data-reveal>
                <Accent text="Create *people*, not generic chatbots." />
              </h2>
              <p className="cz-lead mt-6" data-reveal>
                A persona is more than a demographic line. It is a coherent behavioral profile — what someone wants, what they know, how they decide and what gets in their way — kept consistent across every session.
              </p>
              <dl className="pl-attrs" data-reveal>
                {[
                  ['Who they are', 'Demographics, education, occupation, context and environment'],
                  ['How they think', 'Personality traits, motivations, decision-making style'],
                  ['What they can do', 'Digital literacy, technology adoption, knowledge and experience'],
                  ['What they need', 'Accessibility needs, constraints, communication preferences'],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="pl-note mt-8" data-reveal>
                Save, edit, duplicate and reuse personas in both studios — create manually or with AI assistance.
              </p>
            </div>
            <div className="lg:col-span-7" data-reveal style={{ ['--d' as string]: '.1s' }}>
              <PersonaProfile />
            </div>
          </div>
        </div>
      </section>

      {/* 5 — How it works */}
      <section className="cz-section" aria-labelledby="pl-how">
        <div className="cz-container">
          <SecHead n="04" label="How it works" />
          <h2 id="pl-how" className="cz-h2 max-w-[16em]" data-reveal>
            <Accent text="From persona to insight in *four steps.*" />
          </h2>
          <ol className="pl-steps" role="list">
            {STEPS.map((s, i) => (
              <li key={s.title} data-reveal style={{ ['--d' as string]: `${i * 0.08}s` }}>
                <span className="pl-steps__num" aria-hidden="true">
                  {i + 1}
                </span>
                <h3 className="cz-h4">{s.title}</h3>
                <p className="cz-muted mt-3">{s.text}</p>
              </li>
            ))}
          </ol>
          <div className="pl-engines" data-reveal>
            <p className="cz-label cz-muted">Under the hood</p>
            <ul role="list">
              <li>
                <strong>Persona Engine</strong> — profiles, memory of who the persona is
              </li>
              <li>
                <strong>Simulation Engine</strong> — scenarios, interaction, model orchestration
              </li>
              <li>
                <strong>Evaluation Engine</strong> — scores and findings linked to evidence
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* 6 — Use cases */}
      <section className="cz-section cz-section--wash" aria-labelledby="pl-uses">
        <div className="cz-container">
          <SecHead n="05" label="Use cases" />
          <h2 id="pl-uses" className="cz-h2 max-w-[18em]" data-reveal>
            <Accent text="Built for people who *study people.*" />
          </h2>
          <div className="pl-uses">
            {USE_CASES.map((g) => (
              <div key={g.group} className="pl-uses__group">
                <p className="cz-label cz-muted">{g.group}</p>
                <ul role="list">
                  {g.items.map((u, i) => (
                    <li key={u.title} data-reveal style={{ ['--d' as string]: `${i * 0.05}s` }}>
                      <h3 className="cz-h4">{u.title}</h3>
                      <p className="cz-muted mt-2 text-[0.9375rem]">{u.text}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7 — Why PersonaLoop */}
      <section className="cz-section" aria-labelledby="pl-why">
        <div className="cz-container">
          <SecHead n="06" label="Why PersonaLoop" />
          <div className="cz-grid cz-grid--loose">
            <div className="lg:col-span-5">
              <h2 id="pl-why" className="cz-h2" data-reveal>
                <Accent text="One persona library. *Two disciplines.*" />
              </h2>
              <p className="cz-lead mt-6" data-reveal>
                Training tools and research tools usually live apart. PersonaLoop brings reusable personas, behavioral roleplay and usability exploration onto one foundation.
              </p>
              <div className="pl-honest mt-10" data-reveal>
                <p className="cz-label cz-accent">Simulation, clearly labelled</p>
                <p className="mt-3">
                  Synthetic sessions help you explore and form hypotheses quickly. They do not replace research with real people or produce statistically valid results — so every simulated finding is marked as such, ready to be checked with real participants.
                </p>
                <EvaluationBars compact />
              </div>
            </div>
            <ul className="pl-why lg:col-span-7" role="list">
              {WHY.map((w, i) => (
                <li key={w.title} data-reveal style={{ ['--d' as string]: `${(i % 2) * 0.06}s` }}>
                  <span className="cz-label cz-accent">{String(i + 1).padStart(2, '0')}</span>
                  <h3 className="cz-h4 mt-3">{w.title}</h3>
                  <p className="cz-muted mt-2">{w.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 8 — Early access */}
      <section id="early-access" className="cz-section cz-section--dark pl-signup" aria-labelledby="pl-signup">
        <div className="cz-container">
          <SecHead n="07" label="Early access" dark />
          <div className="cz-grid cz-grid--loose items-start">
            <div className="lg:col-span-5">
              <h2 id="pl-signup" className="cz-h2" data-reveal>
                <Accent text="Be part of the *first generation* of PersonaLoop." />
              </h2>
              <p className="cz-lead mt-6" data-reveal>
                Join the early-access list and help shape the future of synthetic user simulation.
              </p>
              <ul className="pl-list pl-list--light mt-8" data-reveal>
                <li>Early invitations to the first studio</li>
                <li>A say in which scenarios and inputs come first</li>
                <li>Occasional product updates — only if you opt in</li>
              </ul>
            </div>
            <div className="lg:col-span-7" data-reveal style={{ ['--d' as string]: '.1s' }}>
              <div className="pl-form-card">
                <EarlyAccessForm />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 9 — FAQ */}
      <Faq data={{ heading: 'Questions, *answered honestly.*', eyebrow: 'FAQ', anchor: 'faq', background: 'plain', items: FAQ }} chrome={{ num: '08', tight: false }} />
    </article>
  );
}

function SecHead({ n, label, dark = false }: { n: string; label: string; dark?: boolean }) {
  return (
    <div className={`cz-sec-head${dark ? ' pl-sec-head--dark' : ''}`}>
      <span className="cz-label" data-reveal>
        {n}
      </span>
      <span className="cz-label" data-reveal>
        {label}
      </span>
      <span className="cz-rule" data-reveal />
    </div>
  );
}
