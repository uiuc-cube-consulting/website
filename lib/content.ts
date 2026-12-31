// Single source of truth for marketing copy and structured data.
// Edit here; pages re-read at build time.

export const SITE = {
  name: "CUBE Consulting",
  longName: "Champaign-Urbana Business and Engineering Consulting",
  shortName: "CUBE",
  tagline: "Where Passion Meets Purpose.",
  email: "CUBEUIUC@gmail.com",
  instagram: "https://www.instagram.com/cubeconsulting_",
  linkedin: "https://www.linkedin.com/company/je-cube-consulting/",
  linktree: "https://linktr.ee/cubeconsulting",
  // This semester's Google Form. Blank hides every "Apply Now" button; the old
  // form is closed, so paste the new link here before applications open.
  applyForm: "" as string,
  mailingListForm: "https://forms.gle/BWdrC9vJka7QwDeC8",
  copyrightYear: 2027,
} as const;

export const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/projects", label: "Projects" },
  { href: "/services", label: "Services" },
  { href: "/about", label: "About" },
  { href: "/join-us", label: "Join Us" },
  { href: "/contact", label: "Contact" },
] as const;

export const STATS = [
  { label: "Active Members", value: 50, suffix: "" },
  { label: "Projects Completed", value: 180, suffix: "" },
  { label: "Years Running", value: 14, suffix: "" },
] as const;

export const PILLARS = [
  {
    key: "growth",
    title: "Growth",
    blurb:
      "A tight-knit community where consultants mentor each other and grow into the next stage of their careers.",
  },
  {
    key: "impact",
    title: "Impact",
    blurb:
      "Projects that move the needle for real clients, with deliverables that ship and recommendations that get adopted.",
  },
  {
    key: "leadership",
    title: "Leadership",
    blurb:
      "Every consultant takes ownership of a workstream. Senior roles open up each semester as our team scales.",
  },
  {
    key: "diversity",
    title: "Diversity",
    blurb:
      "Engineers, business majors, designers, and scientists working side-by-side. A real cross-disciplinary team.",
  },
] as const;

export const HOME_FEATURE_CARDS = [
  {
    title: "Services",
    blurb:
      "Engagements span strategy, engineering, and design. Fresh thinking applied to real client problems.",
    href: "/services",
  },
  {
    title: "Our Talent",
    blurb:
      "Personable, motivated UIUC undergraduates from across colleges and disciplines.",
    href: "/join-us",
  },
] as const;

export const SOLUTION_AREAS = [
  {
    key: "engineering",
    title: "Engineering",
    blurb:
      "Co-built technical solutions that ship. Web, hardware, AI pipelines, and infrastructure, all delivered in tight feedback loops with the client engineering team.",
  },
  {
    key: "business",
    title: "Business",
    blurb:
      "Market research, financial modeling, and strategy that turns into actionable client recommendations.",
  },
  {
    key: "design",
    title: "Design",
    blurb:
      "Brand systems, product UX, and marketing collateral built with modern tooling and user-centric thinking.",
  },
] as const;

export const SERVICE_CATEGORIES = [
  {
    title: "Business",
    blurb:
      "Market research, financial modeling, and strategy work that turns into actionable client recommendations.",
    points: ["Market & competitor research", "Financial modeling", "Go-to-market strategy", "Operations & process design"],
  },
  {
    title: "Engineering",
    blurb:
      "Hands-on technical work across software, hardware, and infrastructure, built in tight loops with the client team.",
    points: ["Full-stack web development", "Cloud & SaaS solutions", "Hardware prototyping", "Data pipelines & AI"],
  },
  {
    title: "Design",
    blurb:
      "Brand systems, marketing collateral, and user-centric product design, built with modern tooling.",
    points: ["Web & mobile UI", "Brand & marketing assets", "CAD & industrial design", "Design systems"],
  },
] as const;

export type Testimonial = {
  quote: string;
  author: string;
  title?: string;
  company: string;
};

export const TESTIMONIALS: Testimonial[] = [
  {
    quote:
      "Lucky us! We at Inprentus enjoyed working with the University of Illinois Champaign-Urbana Business and Engineering (CUBE) Consulting Group on a spring project. The group offered great analyses to achieve further momentum in the AR market with our revolutionary blazed waveguides. Looking forward to a fall follow-on project!",
    author: "Cynthia Otteman",
    title: "Chief of Staff",
    company: "Inprentus",
  },
  {
    quote:
      "I really enjoyed working with the students from CUBE Consulting. Students have more fresh and innovative ideas that you could expect to find in the professional world.",
    author: "Daniel Krause",
    title: "Co-Owner",
    company: "Cracked",
  },
  {
    quote:
      "It was a pleasure working with CUBE Consulting. They care deeply about their clients' needs and strive to provide innovative solutions. They are very respectful of your time and showed the utmost professionalism. I recommend working with them if you're given the opportunity.",
    author: "Todd Thorstenson",
    title: "Owner",
    company: "Hammerhead Coffee",
  },
];

// Project team composite image (pre-rendered photo card with names + roles).
// Drop a new file under /public/projects/team-<slug>.png and reference here.
export type Project = {
  name: string;
  /** Path under /public to the client logo. */
  logo?: string;
  /** Short industry tag, e.g. "SaaS", "Robotics". Renders as a pill. */
  sector?: string;
  /** One sentence: what the engagement is. Shown under the client name. */
  summary?: string;
  /** Path under /public to the team composite photo. */
  teamImage?: string;
  /** 2-4 deliverables. Shown under a "What we delivered" heading. */
  bullets?: string[];
};

// TODO(web): each entry below still needs `sector`, `summary`, and `bullets`.
// Until they are filled in, /projects shows a client logo and one placeholder
// line — which is the single biggest gap on the site for prospective clients.
// Template:
//   {
//     name: "Replit",
//     logo: "/clients/replit.png",
//     sector: "Developer tools",
//     summary: "Positioning and go-to-market research for a new education tier.",
//     bullets: [
//       "Competitive teardown of 8 adjacent products",
//       "24 user interviews with CS instructors",
//       "Pricing model and launch recommendation",
//     ],
//   },

export const CURRENT_TERM = "Fall 2026";

/**
 * Hero copy for the pages people share. The page and its generated share image
 * (opengraph-image.tsx next to it) both read from here, so they can't drift.
 */
export const PAGE_HEROES = {
  projects: {
    title: "Our Projects.",
    blurb:
      "Every semester our teams partner with founders, operators, and engineering leaders to ship deliverables that move their business forward. Here’s a snapshot of what we’re building this term.",
  },
  services: {
    eyebrow: "What we do",
    title: "Clients and Services.",
    blurb:
      "Over the past decade we’ve delivered more than two hundred engagements across retail, healthcare, energy, robotics, and software. Three core practice areas anchor our work.",
  },
  joinUs: {
    title: "Join the team.",
    blurb:
      "We hire passionate students from every major. Apply if you love solving problems, designing creative solutions, and giving back to your community.",
  },
} as const;

export const PROJECTS: Project[] = [
  {
    name: "Deloitte",
    logo: "/clients/deloitte.png",
  },
  {
    name: "Replit",
    logo: "/clients/replit.png",
  },
  {
    name: "VoiceOS",
    logo: "/clients/voiceos.png",
  },
  {
    name: "Mando",
    logo: "/clients/mando.png",
  },
  {
    name: "Wrike",
    logo: "/clients/wrike2.png",
  },
  {
    name: "SolutionExec",
    logo: "/clients/solutionexec.png",
  },
  {
    name: "VerityXR",
    logo: "/clients/verityxr.png",
  },
];

// Brand directory used by LogoStrip / ClientCarousel / AlumniGrid.
// `logo` is optional — components fall back to a styled text chip when missing.
export type Brand = {
  name: string;
  logo?: string;
  /**
   * True when the logo file is dark ink and therefore disappears on a dark
   * ground. Those are rendered as a light silhouette instead.
   *
   * Measured, not guessed: median ink luminance of each file was compared for
   * contrast against white and against --bg-dark. 20 of the 24 alumni logos
   * are light-ink files built for dark backgrounds; only these four are dark
   * ink. All four brands ship an official white mark, so the silhouette is
   * brand-correct rather than a hack.
   */
  darkInk?: boolean;
  /**
   * Render the mark as a CSS mask filled with the surrounding ink colour
   * instead of an <img>.
   *
   * Used for the single-colour marks sourced as SVG: masking uses only the
   * alpha channel, so the logo comes out crisp at any size and in exactly the
   * colour we want, with no next/image SVG configuration involved.
   */
  mono?: boolean;
};

export const CLIENT_LOGOS: Brand[] = [
  { name: "Earnest Earth",    logo: "/clients/earnest-earth.jpeg" },
  { name: "Cache Energy",     logo: "/clients/cache-energy.jpeg" },
  { name: "Rapyuta Robotics", logo: "/clients/rapyuta-robotics.webp" },
  { name: "PC Buildee",       logo: "/clients/pc-buildee.png" },
  { name: "Panasonic",        logo: "/clients/panasonic.png" },
  { name: "AWS",              logo: "/clients/aws.png" },
  { name: "Inprentus",        logo: "/clients/inprentus.jpg" },
  { name: "Yummy Future",     logo: "/clients/yummy-future.png" },
  { name: "Nasadya",          logo: "/clients/nasadya.png" },
  { name: "AllPeople",        logo: "/clients/allpeople.webp" },
  { name: "Wrike",            logo: "/clients/wrike.png" },
  { name: "Squint",           logo: "/clients/squint.webp" },
  { name: "Nucurrent",        logo: "/clients/nucurrent.png" },
  { name: "GTMshift",         logo: "/clients/gtmshift.jpeg" },
  { name: "Optura",           logo: "/clients/optura.jpeg"},
  // Fall 2026 cohort.
  { name: "Deloitte",         logo: "/clients/deloitte.png" },
  { name: "Replit",           logo: "/clients/replit.png" },
  { name: "VoiceOS",          logo: "/clients/voiceos.png" },
  { name: "Mando",            logo: "/clients/mando.png" },
  { name: "SolutionExec",     logo: "/clients/solutionexec.png" },
  { name: "VerityXR",         logo: "/clients/verityxr.png" },
];

export const PARTNER_LOGOS: Brand[] = [
  { name: "Junior Enterprise",  logo: "/partners/junior-enterprise.png" },
  { name: "Accenture",          logo: "/partners/accenture.png" },
  { name: "Texas Instruments",  logo: "/partners/ti.png" },
  { name: "Grainger Engineering", logo: "/partners/grainger-engineering.png"}
];

export const ALUMNI_PLACEMENTS: Brand[] = [
  // Grouped loosely by sector so the wall reads as clusters rather than a
  // random pile. Entries without `logo` render as a wordmark chip.
  { name: "Microsoft",       logo: "/alumni/microsoft.png" },
  { name: "Google",          logo: "/alumni/google.png" },
  { name: "Apple",           logo: "/alumni/apple.webp" },
  { name: "Amazon",          logo: "/alumni/amazon.png" },
  { name: "Meta",            logo: "/alumni/meta.png" },
  { name: "OpenAI",          logo: "/alumni/openai.svg",   mono: true },
  { name: "NVIDIA",          logo: "/alumni/nvidia.svg",   mono: true },
  { name: "Texas Instruments", logo: "/alumni/texas-instruments.svg", mono: true },
  { name: "Optiver",         logo: "/alumni/optiver.svg",  mono: true },
  { name: "Oracle",          logo: "/alumni/oracle.svg",   mono: true },
  { name: "Rippling",        logo: "/alumni/rippling.svg", mono: true },
  { name: "Scale AI",        logo: "/alumni/scale.webp" },
  { name: "McKinsey",        logo: "/alumni/mckinsey.png" },
  { name: "BCG",             logo: "/alumni/bcg.png", darkInk: true },
  { name: "Bain & Co.",      logo: "/alumni/bain.png", darkInk: true },
  { name: "Deloitte",        logo: "/alumni/deloitte.png" },
  // Accenture doubles as an affiliation; same file serves both lists.
  { name: "Accenture",       logo: "/partners/accenture.png", mono: true },
  { name: "PwC",             logo: "/alumni/pwc.svg",      mono: true },
  { name: "KPMG",            logo: "/alumni/kpmg.png" },
  { name: "Crowe",           logo: "/alumni/crowe.png" },
  { name: "Citadel",         logo: "/alumni/citadel.svg",  mono: true },
  { name: "Jump Trading",    logo: "/alumni/jump-trading.svg", mono: true },
  { name: "CME Group",       logo: "/alumni/cme-group.svg", mono: true },
  { name: "JPMorgan Chase",  logo: "/alumni/jpmorgan-chase.svg", mono: true },
  { name: "Capital One",     logo: "/alumni/capital-one.webp" },
  { name: "Citi",            logo: "/alumni/citi.png" },
  { name: "Synchrony",       logo: "/alumni/synchrony.png" },
  { name: "DRW",             logo: "/alumni/drw.svg",      mono: true },
  { name: "Rivian",          logo: "/alumni/rivian.png" },
  { name: "Caterpillar",     logo: "/alumni/caterpillar.png" },
  { name: "Boeing",          logo: "/alumni/boeing.png", darkInk: true },
  { name: "SpaceX",          logo: "/alumni/spacex.svg",   mono: true },
];

// The exec board's tentative Spring 2027 schedule. Internal steps (deliberations,
// interviewer training) and unconfirmed rooms are left out on purpose.
export const RECRUITMENT = {
  semester: "Spring 2027",
  appsOpen: "01/11/27",
  appsOpenTime: "12:00 PM",
  appsDue: "01/24/27",
  appsDueTime: "9:00 AM",
  timeline: [
    { date: "Jan 11", event: "Applications Open — 12:00 PM" },
    { date: "Jan 19-22", event: "Tabling Week — find us around campus" },
    { date: "Jan 20", event: "Info Night and Networking — 6:30-8:30 PM" },
    { date: "Jan 21", event: "Networking and Games — 6:30 PM" },
    { date: "Jan 21", event: "Case Interview Workshop — 8:00-9:00 PM" },
    { date: "Jan 24", event: "Applications Due — 9:00 AM" },
    { date: "Jan 26", event: "Invite-only Case Training — 7:00-8:00 PM" },
    { date: "Jan 27-29", event: "First Round Interviews" },
    { date: "Jan 30", event: "Networking Social — 6:00-8:00 PM" },
    { date: "Jan 31", event: "First Round Results" },
    { date: "Feb 2-4", event: "Second Round Group Interviews" },
    { date: "Feb 5", event: "Final Decisions" },
  ],
} as const;

export const FAQS = [
  {
    q: "What kinds of projects does CUBE take on?",
    a: "Engagements range from go-to-market strategy and market research to full-stack engineering builds, AI pipelines, hardware prototyping, and design systems. Every semester we work with a mix of startups, mid-market firms, and Fortune 500 clients.",
  },
  {
    q: "How should I prepare for the case interview?",
    a: "We use Bain-style case frameworks. Read through one or two case prep books (Case in Point, Case Interview Secrets) and practice three or four cases out loud with a partner. We host an interview workshop during recruitment to walk you through our format.",
  },
  {
    q: "How long is a project?",
    a: "Twelve to fourteen weeks, one UIUC semester. Teams kick off in week one and present final deliverables in week thirteen or fourteen.",
  },
  {
    q: "Who is on a project team?",
    a: "One Project Manager, three to five Consultants, and an Executive Partner who reviews at key checkpoints. PMs run scope and client comms; consultants own workstreams; partners review the work.",
  },
  {
    q: "What makes CUBE different from other consulting clubs?",
    a: "Two things. First, real social belonging. Most of our consultants describe CUBE as where they made their closest friends at UIUC. Second, a project pipeline that punches well above its weight, with alumni placed at top firms across consulting, banking, tech, and product.",
  },
] as const;

// Member portal resources (Drive folders, templates, forms).
// Update these links to point at the real Drive folder / Doc URLs.
// `group` controls how resources are clustered in the portal UI.
export type ResourceGroup = "onboarding" | "project" | "brand";

export const PORTAL_RESOURCES = [
  {
    title: "Member Handbook",
    description: "Start here. Onboarding, policies, and expectations for consultants.",
    href: "https://drive.google.com/drive/u/0/folders/1Cq1PIjUgjuJ6qkuxWPLGvumn4SiHyki2",
    icon: "users",
    group: "onboarding" as ResourceGroup,
  },
  {
    title: "Case Prep Library",
    description: "Curated case interview prep materials and worked examples.",
    href: "https://drive.google.com",
    icon: "book",
    group: "onboarding" as ResourceGroup,
  },
  {
    title: "Project SOPs",
    description: "Standard operating procedures for kickoff, midpoint, and final delivery.",
    href: "https://drive.google.com/drive/u/0/folders/1W2mPlLQ1CwIPFghbXzyO-s0dP9cf69Rr",
    icon: "file",
    group: "project" as ResourceGroup,
  },
  {
    title: "Slide Templates",
    description: "Branded slide deck templates for client deliverables.",
    href: "https://drive.google.com/drive/u/0/folders/1PZu8aAHQR6jsX7Aor6eOVlTL2G152xp1",
    icon: "presentation",
    group: "project" as ResourceGroup,
  },
  {
    title: "Forms",
    description: "Reimbursement, project intake, and feedback forms.",
    href: "https://drive.google.com",
    icon: "clipboard",
    group: "project" as ResourceGroup,
  },
  {
    title: "Brand Assets",
    description: "Logo files, color tokens, and approved photography.",
    href: "https://drive.google.com/drive/u/0/folders/1PZu8aAHQR6jsX7Aor6eOVlTL2G152xp1",
    icon: "image",
    group: "brand" as ResourceGroup,
  },
] as const;

export const RESOURCE_GROUP_LABELS: Record<ResourceGroup, { title: string; blurb: string }> = {
  onboarding: {
    title: "Onboarding",
    blurb: "Where new consultants should start.",
  },
  project: {
    title: "Project work",
    blurb: "Templates, SOPs, and forms used during engagements.",
  },
  brand: {
    title: "Brand",
    blurb: "Approved assets for decks, social, and external comms.",
  },
};
