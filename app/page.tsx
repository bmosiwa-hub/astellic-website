import Link from "next/link";
import Image from "next/image";
import OperatingModelDiagram from "@/components/OperatingModelDiagram";
import AfricaPresenceMap from "@/components/AfricaPresenceMap";
import WhoWeWorkWithSection from "@/components/WhoWeWorkWithSection";
import ExpertiseSection from "@/components/ExpertiseSection";
import { Reveal, FadeUp } from "@/components/Reveal";
import { featuredStories, ACCENT_CLASSES, storyImage } from "@/lib/stories";
import { LATEST_PERSPECTIVE, perspectiveHref } from "@/lib/perspectives";

const featured = featuredStories();

const commitments = [
  {
    label: "We Stay",
    desc: "Most advisors hand over a report and leave. Astellic stays. Our work does not end with a document. It ends when the learning is being used.",
  },
  {
    label: "We Are Honest",
    desc: "We tell clients what the evidence shows, including when it shows problems. That is not a risk. That is the service.",
  },
  {
    label: "We Know the Context",
    desc: "Our advice is grounded in how African systems actually work, not how they should work in theory. That difference changes everything.",
  },
  {
    label: "We Are Specialists",
    desc: "We do three things with exceptional depth. We do not try to be everything to everyone. That focus is what makes our work reliable.",
  },
  {
    label: "We Are Practically Useful",
    desc: "Every analysis Astellic produces helps a client make a better decision, improve a system, or solve a real problem.",
  },
];



export default function Home() {
  return (
    <>
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative bg-brand-navy text-white py-24 sm:py-28 lg:py-32 px-6 overflow-hidden min-h-[72vh] flex items-center">
        <Image
          src="/images/hero-home.jpg"
          alt="African policy advisory environment"
          fill
          className="object-cover hero-kenburns"
          priority
        />
        {/* Gradient scrim — darker where the text sits, for legibility over bright photo areas */}
        <div className="absolute inset-0 bg-gradient-to-br from-black/85 via-black/60 to-black/35 pointer-events-none" />
        <div className="relative w-full min-w-0 max-w-3xl mx-auto text-center">
          <h1 className="text-white text-3xl sm:text-4xl md:text-5xl font-bold leading-snug mb-4 animate-fade-up">
            Health Policy and Systems Advisory
          </h1>
          <p className="text-gray-200 text-base sm:text-lg italic leading-relaxed mb-10 sm:mb-12 animate-fade-up delay-100">
            Bridging the gap between what evidence shows, what policy intends and what systems deliver
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center animate-fade-up delay-200">
            <Link
              href="/about/contact"
              className="inline-flex items-center justify-center gap-2 bg-brand-gold hover:bg-brand-gold/90 text-white px-8 py-4 rounded font-semibold text-base transition-all duration-200 hover:scale-[1.02]"
            >
              Discuss an Engagement
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </Link>
            <Link
              href="/astellic-in-action"
              className="inline-flex items-center justify-center gap-2 border border-white/30 hover:border-white text-white px-8 py-4 rounded font-semibold text-base transition-colors"
            >
              Explore Our Work
            </Link>
          </div>
        </div>
      </section>

      {/* ── Founder-led experience band ──────────────────────────────────── */}
      <section className="bg-[#0b1a38] border-b border-white/10 py-10 px-6">
        <div className="max-w-5xl mx-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-0 divide-x divide-white/10">
            {[
              { value: "12+", label: "Countries",          sub: "Founder-led assignments" },
              { value: "20+", label: "Engagements",        sub: "Research · policy · delivery" },
              { value: "11+", label: "Years experience", sub: "Founder, across African systems" },
              { value: "5", label: "Publications & guides", sub: "Peer-reviewed + technical" },
            ].map((stat, i) => (
              <Reveal key={stat.label} variant="up" delay={i * 80}>
                <div className="text-center px-4 py-4 first:pl-0 last:pr-0">
                  <p className="text-brand-gold font-black text-3xl md:text-4xl leading-none mb-1 tabular-nums">
                    {stat.value}
                  </p>
                  <p className="text-white font-bold text-sm tracking-wide">{stat.label}</p>
                  <p className="text-gray-500 text-xs mt-0.5">{stat.sub}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ── Operating Model ──────────────────────────────────────────────── */}
      <section className="py-24 px-6 bg-brand-light">
        <div className="max-w-5xl mx-auto">
          <FadeUp className="text-center mb-10">
            <p className="text-brand-muted text-base font-bold uppercase tracking-[0.2em] mb-3">
              Our Operating Model
            </p>
            <p className="text-brand-muted text-lg max-w-2xl mx-auto leading-relaxed">
              We help governments, development partners and private institutions connect evidence,
              policy, and delivery into a single adaptive architecture that improves how health systems
              perform in practice.
            </p>
          </FadeUp>
          <Reveal variant="scale" delay={150}>
            <OperatingModelDiagram />
          </Reveal>
        </div>
      </section>

      {/* ── Areas of Expertise ───────────────────────────────────────────── */}
      <ExpertiseSection />

      {/* ── Featured Work ────────────────────────────────────────────────── */}
      <section className="py-24 px-6 bg-white">
        <div className="max-w-6xl mx-auto">
          <FadeUp>
            <div className="grid md:grid-cols-[1fr_auto] gap-6 items-end mb-10">
              <div>
                <p className="text-brand-gold text-base font-bold uppercase tracking-[0.2em] mb-3">
                  Astellic in Action
                </p>
                <p className="text-brand-muted text-lg max-w-xl leading-relaxed">
                  Real work from across African health and development systems — evidence generated,
                  policy designed, delivery made to work.
                </p>
              </div>
              <Link
                href="/astellic-in-action"
                className="inline-flex items-center gap-2 border border-brand-navy text-brand-navy font-semibold px-5 py-2.5 rounded hover:bg-brand-navy hover:text-white transition-colors text-sm whitespace-nowrap"
              >
                Explore all stories
              </Link>
            </div>
          </FadeUp>

          <div className="grid md:grid-cols-3 gap-6">
            {featured.map((s, i) => {
              const a = ACCENT_CLASSES[s.accent];
              return (
                <Reveal key={s.slug} variant="up" delay={i * 90}>
                  <Link
                    href={`/astellic-in-action/${s.slug}`}
                    className="group bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden flex flex-col h-full lift"
                  >
                    <div className="relative h-40 w-full overflow-hidden">
                      <Image
                        src={storyImage(s.slug)}
                        alt=""
                        fill
                        className="object-cover group-hover:scale-105 transition-transform duration-500"
                        sizes="(max-width: 768px) 100vw, 33vw"
                      />
                      <div className="absolute inset-0 bg-brand-navy/25" />
                    </div>
                    <div className={`h-1.5 ${a.bg}`} />
                    <div className="p-6 flex flex-col gap-3 flex-1">
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${a.dot}`} />
                        <span className="text-[11px] font-bold uppercase tracking-widest text-brand-muted">
                          {s.portfolio}
                        </span>
                      </div>
                      <h3 className="font-bold text-brand-navy text-lg leading-snug group-hover:text-brand-teal transition-colors">
                        {s.title}
                      </h3>
                      <p className="text-brand-muted text-sm leading-relaxed flex-1">{s.subtitle}</p>
                      <p className="text-[11px] text-brand-muted/80 border-t border-gray-100 pt-3">
                        {s.attribution}
                      </p>
                      <span className="inline-flex items-center gap-1 text-brand-gold font-semibold text-sm group-hover:gap-2 transition-all">
                        Read the story →
                      </span>
                    </div>
                  </Link>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Astellic Perspectives ────────────────────────────────────────── */}
      <section className="py-20 px-6 bg-brand-light">
        <div className="max-w-6xl mx-auto">
          <FadeUp>
            <div className="grid md:grid-cols-[1fr_auto] gap-6 items-end mb-10">
              <div>
                <p className="text-brand-gold text-base font-bold uppercase tracking-[0.2em] mb-3">
                  Astellic Insights
                </p>
                <h2 className="text-3xl font-bold text-brand-navy mb-3">
                  Astellic Perspectives
                </h2>
                <p className="text-brand-muted text-lg max-w-xl leading-relaxed">
                  Our own analysis of evidence, policy and implementation in Africa &mdash; a view, not a summary.
                </p>
              </div>
              <Link
                href="/insights"
                className="inline-flex items-center gap-2 border border-brand-navy text-brand-navy font-semibold px-5 py-2.5 rounded hover:bg-brand-navy hover:text-white transition-colors text-sm whitespace-nowrap"
              >
                All Insights
              </Link>
            </div>
          </FadeUp>

          <Reveal variant="up">
            <Link
              href={perspectiveHref(LATEST_PERSPECTIVE)}
              className="group grid md:grid-cols-[1.4fr_1fr] bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden lift"
            >
              <div className="p-8 md:p-10 order-2 md:order-1 flex flex-col justify-center">
                <div className="flex items-center gap-2 mb-4">
                  <span className="text-xs font-bold uppercase tracking-widest text-white bg-brand-navy px-2.5 py-1 rounded">
                    Perspectives {LATEST_PERSPECTIVE.no}
                  </span>
                  <span className="text-xs text-brand-muted">{LATEST_PERSPECTIVE.date}</span>
                </div>
                <h3 className="text-2xl md:text-3xl font-bold text-brand-navy leading-snug mb-2 group-hover:text-brand-teal transition-colors">
                  {LATEST_PERSPECTIVE.title}
                </h3>
                <p className="text-brand-gold font-semibold mb-4">{LATEST_PERSPECTIVE.subtitle}</p>
                <p className="text-brand-muted text-base leading-relaxed mb-5">{LATEST_PERSPECTIVE.summary}</p>
                <div className="flex flex-wrap gap-2 mb-6">
                  {LATEST_PERSPECTIVE.tags.map((t) => (
                    <span key={t} className="text-[11px] font-medium text-brand-navy bg-brand-light px-3 py-1 rounded-full">
                      {t}
                    </span>
                  ))}
                </div>
                <span className="inline-flex items-center gap-1 text-brand-gold font-semibold text-sm group-hover:gap-2 transition-all">
                  Read the Perspective →
                </span>
              </div>
              <div className="order-1 md:order-2 relative flex items-center justify-center p-8 md:p-10 overflow-hidden bg-gradient-to-br from-[#0d1f44] to-brand-navy">
                <div aria-hidden className="absolute right-0 top-1/2 -translate-y-1/2 w-56 h-56 rounded-full bg-brand-gold/15 blur-3xl" />
                <Image
                  src={LATEST_PERSPECTIVE.cover}
                  alt={`${LATEST_PERSPECTIVE.title} — cover`}
                  width={1490}
                  height={2105}
                  sizes="(max-width: 768px) 60vw, 360px"
                  className="relative w-auto h-72 md:h-[27rem] rounded-md shadow-2xl ring-1 ring-white/15 group-hover:-translate-y-1 group-hover:scale-[1.02] transition-transform duration-300"
                />
              </div>
            </Link>
          </Reveal>
        </div>
      </section>

      {/* ── Who We Work With ─────────────────────────────────────────────── */}
      <WhoWeWorkWithSection />

      {/* ── Five Commitments ─────────────────────────────────────────────── */}
      <section className="py-20 px-6 bg-brand-navy text-white">
        <div className="max-w-5xl mx-auto">
          <FadeUp className="text-center mb-14">
            <p className="text-brand-gold text-base font-bold uppercase tracking-[0.2em] mb-3">
              Our Commitments
            </p>
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              What Every Astellic Engagement Means
            </h2>
            <p className="text-gray-400 text-lg max-w-xl mx-auto leading-relaxed">
              These are not values statements. They are operating principles that govern every engagement.
            </p>
          </FadeUp>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {commitments.map((c, i) => (
              <Reveal key={c.label} variant="up" delay={i * 70}>
                <div className={`bg-white/5 rounded-xl p-6 border border-white/10 hover:border-brand-gold/50 hover:bg-white/8 transition-all duration-300 h-full ${i === 4 ? "sm:col-span-2 lg:col-span-1" : ""}`}>
                  <div className="w-6 h-0.5 bg-brand-gold mb-3 rounded" />
                  <p className="text-brand-gold font-bold text-base mb-2">{c.label}</p>
                  <p className="text-gray-300 text-sm leading-relaxed">{c.desc}</p>
                </div>
              </Reveal>
            ))}
          </div>
          <FadeUp delay={200}>
            <div className="text-center mt-10">
              <Link
                href="/why-astellic"
                className="inline-flex items-center gap-2 border border-white/30 hover:border-white text-white font-semibold px-6 py-3 rounded transition-colors text-sm"
              >
                Why Institutions Choose Astellic
              </Link>
            </div>
          </FadeUp>
        </div>
      </section>

      {/* ── Typographic Declaration ──────────────────────────────────────── */}
      <section className="py-24 px-6 bg-white overflow-hidden">
        <div className="max-w-6xl mx-auto">
          <FadeUp>
            <div className="relative">
              {/* Large decorative quotation mark */}
              <div
                aria-hidden="true"
                className="absolute -top-8 -left-4 text-[10rem] md:text-[14rem] font-black leading-none select-none pointer-events-none"
                style={{ color: "rgba(212,175,55,0.08)" }}
              >
                &ldquo;
              </div>
              <p className="relative text-[clamp(1.75rem,4.5vw,3.5rem)] font-bold text-brand-navy leading-[1.15] max-w-4xl">
                The firms that close the implementation gap are not the ones with the longest service lists.
                They are the ones who{" "}
                <span className="text-brand-gold italic">stayed.</span>
              </p>
            </div>
            <div className="mt-8 flex items-center gap-4">
              <div className="w-10 h-0.5 bg-brand-gold rounded" />
              <p className="text-brand-muted text-sm">Astellic operating principle</p>
            </div>
          </FadeUp>
        </div>
      </section>


      {/* ── Geographic Presence & Track Record ───────────────────────────── */}
      <section className="bg-brand-navy text-white py-20 px-6">
        <div className="max-w-6xl mx-auto">
          <FadeUp>
            <p className="text-brand-gold text-base font-bold uppercase tracking-[0.2em] mb-2 text-center">
              Astellic Team Experience &amp; Reach
            </p>
            <p className="text-gray-400 text-sm text-center mb-12 max-w-2xl mx-auto">
              The institutions and geographies behind the Astellic team&rsquo;s work.
            </p>
          </FadeUp>

          <div className="grid md:grid-cols-[auto_1fr] gap-14 items-start">
            {/* Africa presence map */}
            <Reveal variant="left" delay={80}>
              <AfricaPresenceMap theme="dark" className="w-[240px] lg:w-[280px] shrink-0" />
            </Reveal>

            {/* Stats columns */}
            <div className="space-y-10">
              <div className="grid sm:grid-cols-3 gap-8">
                {[
                  {
                    label: "Sectors",
                    items: ["Health policy", "Health financing", "Primary health care", "Health information systems"],
                  },
                  {
                    label: "Institutions Worked With",
                    items: ["Bilateral donors (FCDO, USAID)", "Multilateral agencies (WHO, UNICEF, World Bank)", "National line ministries", "International NGOs & implementers"],
                  },
                  {
                    label: "Institutions Engaged",
                    items: ["Gavi", "Global Fund", "Africa CDC", "Gates Foundation", "AFIDEP", "VillageReach", "Palladium", "DAI"],
                  },
                ].map((col, i) => (
                  <Reveal key={col.label} variant="up" delay={i * 80}>
                    <p className="text-base font-bold uppercase tracking-widest text-brand-gold mb-4">{col.label}</p>
                    <ul className="space-y-2">
                      {col.items.map((item) => (
                        <li key={item} className="flex items-start gap-2 text-sm text-gray-300">
                          <span className="w-1 h-1 rounded-full bg-brand-gold mt-2 shrink-0" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </Reveal>
                ))}
              </div>

              {/* Methodological strengths */}
              <Reveal variant="up" delay={150}>
                <div className="bg-white/5 border border-white/10 rounded-xl px-6 py-5">
                  <p className="text-base font-bold uppercase tracking-widest text-brand-gold mb-4">Methodological Strengths</p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      "Political Economy Analysis (PEA)",
                      "Adaptive MERL System Design",
                      "Data Quality Assurance (DQA)",
                      "Health Systems Financing Diagnostics",
                      "Programme Evaluation",
                      "Theory of Change Development",
                      "Institutional Capacity Diagnostics",
                      "Evidence Synthesis & Policy Translation",
                      "Implementation Readiness Assessment",
                    ].map((m) => (
                      <span key={m} className="text-xs text-gray-300 bg-white/5 border border-white/10 px-3 py-1.5 rounded-lg hover:border-brand-gold/30 transition-colors">
                        {m}
                      </span>
                    ))}
                  </div>
                </div>
              </Reveal>
            </div>
          </div>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────────────────── */}
      <section className="bg-brand-navy text-white py-24 px-6">
        <div className="max-w-3xl mx-auto text-center">
          <FadeUp>
            <p className="text-brand-gold text-base font-bold uppercase tracking-[0.2em] mb-6">
              Start Here
            </p>
            <h2 className="text-4xl md:text-5xl font-bold leading-tight mb-6">
              Working through a complex development challenge?
            </h2>
          </FadeUp>
          <FadeUp delay={100}>
            <p className="text-gray-300 text-xl leading-relaxed mb-10 max-w-2xl mx-auto">
              We work with governments, donors, corporations, and development partners.
              Tell us what you are working on; we will tell you honestly whether we can help.
            </p>
          </FadeUp>
          <FadeUp delay={180}>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link
                href="/about/contact"
                className="inline-flex items-center justify-center gap-2 bg-brand-gold hover:bg-brand-gold/90 text-white font-semibold px-10 py-4 rounded text-base transition-all duration-200 hover:scale-[1.02]"
              >
                Discuss a challenge
              </Link>
              <Link
                href="/about"
                className="inline-flex items-center justify-center gap-2 border border-white/30 hover:border-white text-white font-semibold px-10 py-4 rounded text-base transition-colors"
              >
                About Astellic
              </Link>
            </div>
          </FadeUp>
        </div>
      </section>
    </>
  );
}
