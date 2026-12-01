/*
 * PersonaLoop product visuals (ADR-050): static, accessible HTML/SVG mockups of the planned
 * product in the Cozomia palette (charcoal, vermilion, paper). Every mockup is labelled as an
 * illustration — no real data, no screenshots of a finished product.
 */

const PERSONAS = [
  { initials: 'EA', name: 'Elif, 52', trait: 'Teacher · cautious', x: 16, y: 20, tone: 'ink' },
  { initials: 'MK', name: 'Mert, 34', trait: 'Sales lead · skeptical', x: 84, y: 18, tone: 'red' },
  { initials: 'SN', name: 'Selin, 23', trait: 'Student · fast, impatient', x: 90, y: 66, tone: 'ink' },
  { initials: 'DY', name: 'Deniz, 41', trait: 'Procurement · detail-driven', x: 12, y: 72, tone: 'paper' },
  { initials: 'OB', name: 'Oğuz, 67', trait: 'Retired · low digital confidence', x: 56, y: 88, tone: 'red' },
] as const;

/** Hero: several personas connected to one simulation engine, feeding both studios. */
export function HeroSimulation() {
  return (
    <figure className="pl-sim" aria-label="Illustration: five personas connected to the PersonaLoop simulation engine, feeding the Roleplay and Synthetic User Testing studios">
      <svg className="pl-sim__lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <circle cx="50" cy="50" r="22" className="pl-sim__orbit" />
        <circle cx="50" cy="50" r="38" className="pl-sim__orbit pl-sim__orbit--outer" />
        {PERSONAS.map((p) => (
          <line key={p.initials} x1="50" y1="50" x2={p.x} y2={p.y} className="pl-sim__link" />
        ))}
      </svg>
      <div className="pl-sim__core" aria-hidden="true">
        <span className="cz-label">Simulation</span>
        <strong>Engine</strong>
      </div>
      {PERSONAS.map((p, i) => (
        <div key={p.initials} className="pl-sim__node" style={{ left: `${p.x}%`, top: `${p.y}%`, ['--i' as string]: i }} aria-hidden="true">
          <span className={`pl-avatar pl-avatar--${p.tone}`}>{p.initials}</span>
          <span className="pl-sim__tag">
            <strong>{p.name}</strong>
            <span>{p.trait}</span>
          </span>
        </div>
      ))}
      <figcaption className="pl-sim__out">
        <span>
          <span className="pl-dot pl-dot--ink" aria-hidden="true" /> Roleplay · evaluation ready
        </span>
        <span>
          <span className="pl-dot pl-dot--red" aria-hidden="true" /> UX test · 6 findings
        </span>
      </figcaption>
    </figure>
  );
}

function WindowBar({ title }: { title: string }) {
  return (
    <div className="pl-win__bar">
      <span className="pl-win__dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="pl-win__title">{title}</span>
      <span className="pl-win__badge">Illustrative</span>
    </div>
  );
}

/** Roleplay Studio: persona + scenario, conversation, evaluation summary. */
export function RoleplayMockup() {
  return (
    <figure className="pl-win" aria-label="Illustrative Roleplay Studio screen: a renewal negotiation with a skeptical procurement persona and its evaluation">
      <WindowBar title="Roleplay Studio — Renewal negotiation" />
      <div className="pl-win__body pl-rp">
        <aside className="pl-rp__side">
          <p className="pl-mini-label">Persona</p>
          <div className="pl-chip-persona">
            <span className="pl-avatar pl-avatar--paper pl-avatar--sm">DY</span>
            <span>
              <strong>Deniz Yılmaz</strong>
              <span>Procurement lead · detail-driven</span>
            </span>
          </div>
          <p className="pl-mini-label mt-4">Scenario</p>
          <p className="pl-rp__scenario">Annual contract renewal. Budget cut by 15%. Goal: keep the account without discounting the core plan.</p>
          <p className="pl-mini-label mt-4">Difficulty</p>
          <div className="pl-seg" role="presentation">
            <span>Easy</span>
            <span>Medium</span>
            <span className="is-on">Hard</span>
          </div>
        </aside>
        <div className="pl-rp__chat">
          <p className="pl-msg pl-msg--them">
            <span className="pl-msg__who">Deniz · turn 3</span>
            Your price went up while our usage went down. Why should we renew at all?
          </p>
          <p className="pl-msg pl-msg--me">
            <span className="pl-msg__who">You · turn 4</span>
            That’s fair. Before we talk price — which part of the product did your team actually use this year?
          </p>
          <p className="pl-msg pl-msg--them">
            <span className="pl-msg__who">Deniz · turn 5</span>
            Mostly reporting. Honestly, half the seats were idle.
          </p>
          <div className="pl-rp__eval">
            <div className="flex items-center justify-between gap-3">
              <p className="pl-mini-label">Evaluation summary</p>
              <span className="pl-evidence">Evidence: turn 4</span>
            </div>
            <EvaluationBars
              rows={[
                ['Active listening', 82],
                ['Empathy', 74],
                ['Persuasion', 58],
                ['Problem-solving', 66],
              ]}
            />
          </div>
        </div>
      </div>
    </figure>
  );
}

const FINDINGS = [
  { sev: 'High', who: 'Oğuz, 67', text: 'Did not notice the “Have a code?” link; abandoned the task.', where: 'Step 3 · Cart' },
  { sev: 'Medium', who: 'Selin, 23', text: 'Applied the code, but missed that shipping was recalculated.', where: 'Step 4 · Summary' },
  { sev: 'Low', who: 'Elif, 52', text: 'Hesitated at “Promo” vs “Gift card” wording.', where: 'Step 3 · Cart' },
] as const;

/** Synthetic User Testing Studio: input, personas, task, findings. */
export function UsabilityMockup() {
  return (
    <figure className="pl-win" aria-label="Illustrative Synthetic User Testing screen: three personas attempt to apply a discount code in a checkout prototype, with usability findings">
      <WindowBar title="Synthetic User Testing — Checkout v2" />
      <div className="pl-win__body pl-ux">
        <div className="pl-ux__row">
          <div>
            <p className="pl-mini-label">Input</p>
            <p className="pl-file">
              <span aria-hidden="true">▣</span> checkout-v2.fig · 6 screens
            </p>
          </div>
          <div>
            <p className="pl-mini-label">Personas</p>
            <div className="pl-avatars">
              <span className="pl-avatar pl-avatar--red pl-avatar--sm">OB</span>
              <span className="pl-avatar pl-avatar--ink pl-avatar--sm">SN</span>
              <span className="pl-avatar pl-avatar--paper pl-avatar--sm">EA</span>
            </div>
          </div>
        </div>
        <div className="pl-ux__task">
          <p className="pl-mini-label">Task</p>
          <p>Find and apply a discount code, then complete the purchase.</p>
          <div className="pl-ux__progress" aria-hidden="true">
            <span style={{ width: '100%' }} />
            <span style={{ width: '62%' }} className="is-red" />
            <span style={{ width: '88%' }} />
          </div>
          <p className="pl-ux__meta">2 of 3 personas completed · median 6 steps</p>
        </div>
        <ul className="pl-findings" aria-label="Findings">
          {FINDINGS.map((f) => (
            <li key={f.text}>
              <span className={`pl-sev pl-sev--${f.sev.toLowerCase()}`}>{f.sev}</span>
              <span>
                {f.text}
                <span className="pl-findings__meta">
                  {f.who} · {f.where}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <p className="pl-sim-label">Simulated session — validate with real participants</p>
      </div>
    </figure>
  );
}

const TRAITS = [
  ['Openness', 38],
  ['Conscientiousness', 86],
  ['Patience with technology', 30],
  ['Need for reassurance', 78],
] as const;

/** Persona Engine: one example profile, the strongest visual of the page. */
export function PersonaProfile() {
  return (
    <figure className="pl-persona" aria-label="Example persona profile: Oğuz Bayram, 67, retired accountant with low digital confidence">
      <div className="pl-persona__head">
        <span className="pl-avatar pl-avatar--red pl-avatar--lg" aria-hidden="true">
          OB
        </span>
        <div>
          <p className="pl-mini-label">Persona · v3 · used in 4 scenarios</p>
          <p className="pl-persona__name">Oğuz Bayram, 67</p>
          <p className="pl-persona__role">Retired accountant · lives alone in İzmir · shops online for his grandchildren</p>
        </div>
      </div>

      <div className="pl-persona__grid">
        <div className="pl-persona__cell">
          <p className="pl-mini-label">Personality</p>
          <ul className="pl-traits">
            {TRAITS.map(([k, v]) => (
              <li key={k}>
                <span>{k}</span>
                <span className="pl-trait-bar" role="img" aria-label={`${v} of 100`}>
                  <i style={{ width: `${v}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="pl-persona__cell">
          <p className="pl-mini-label">Motivation</p>
          <p>Wants to get things right the first time. Avoids anything that “might charge the card twice”.</p>
          <p className="pl-mini-label mt-5">Digital literacy</p>
          <div className="pl-scale">
            <span className="pl-scale__steps" role="img" aria-label="2 of 5">
              {[1, 2, 3, 4, 5].map((n) => (
                <i key={n} className={n <= 2 ? 'is-on' : undefined} />
              ))}
            </span>
            <span>Basic · tablet user, large text</span>
          </div>
        </div>
        <div className="pl-persona__cell">
          <p className="pl-mini-label">Behavioral patterns</p>
          <ul className="pl-bullets">
            <li>Reads every label before tapping</li>
            <li>Calls his daughter when unsure</li>
            <li>Ignores small links and icon-only buttons</li>
          </ul>
        </div>
        <div className="pl-persona__cell">
          <p className="pl-mini-label">Decision-making</p>
          <p>Slow and deliberate. Trusts familiar brands and phone support over chat. Abandons when costs change late.</p>
          <p className="pl-mini-label mt-5">Accessibility</p>
          <p>Reading glasses; prefers 18 px+ text and high contrast.</p>
        </div>
      </div>

      <div className="pl-persona__foot">
        <span>Consistency check · same traits in all 4 scenarios</span>
        <span className="pl-persona__actions" aria-hidden="true">
          <span>Edit</span>
          <span>Duplicate</span>
          <span>Use in a scenario</span>
        </span>
      </div>
    </figure>
  );
}

/** Score bars of the Evaluation Engine (values are illustrative). */
export function EvaluationBars({ rows, compact = false }: { rows?: readonly (readonly [string, number])[]; compact?: boolean }) {
  const data = rows ?? [
    ['Task success', 67],
    ['Comprehension', 54],
    ['Interaction friction', 41],
  ];
  return (
    <ul className={`pl-bars${compact ? ' pl-bars--compact' : ''}`} aria-label={compact ? 'Illustrative UX metrics' : 'Illustrative evaluation scores'}>
      {data.map(([k, v]) => (
        <li key={k}>
          <span>{k}</span>
          <span className="pl-bars__track" aria-hidden="true">
            <i style={{ width: `${v}%` }} />
          </span>
          <span className="pl-bars__val">{v}</span>
        </li>
      ))}
    </ul>
  );
}
