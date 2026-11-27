/** Browser-safe Indian Government Grants & Schemes catalog + eligibility matcher for Startups & Businesses/MSMEs. */

export type SchemeKind = 'grant' | 'subsidy' | 'credit';
export type EntityKind = 'startup' | 'business';
export type AgeBand = 'under_2' | '2_to_5' | 'over_5';

export type GovtScheme = {
  id: string;
  name: string;
  shortName: string;
  ministry: string;
  kind: SchemeKind;
  maxAmountLabel: string;
  maxAmountInr: number;
  entityKinds: EntityKind[];
  stages: string[];
  sectors: string[]; // empty = sector agnostic
  requiresDpiit: boolean;
  requiresUdyam: boolean;
  maxAgeYears: number | null; // null = no age limit
  summary: string;
  benefits: string[];
  documents: string[];
  officialUrl: string;
  applySteps: string[];
};

export const GOVT_SCHEMES: GovtScheme[] = [
  {
    id: 'sisfs',
    name: 'Startup India Seed Fund Scheme (SISFS)',
    shortName: 'SISFS',
    ministry: 'DPIIT, Ministry of Commerce & Industry',
    kind: 'grant',
    maxAmountLabel: 'Up to ₹20L Grant + ₹50L Convertible / Debt',
    maxAmountInr: 7_000_000,
    entityKinds: ['startup'],
    stages: ['idea', 'mvp', 'early_traction', 'deeptech', 'social_impact'],
    sectors: [],
    requiresDpiit: true,
    requiresUdyam: false,
    maxAgeYears: 2,
    summary: 'Financial assistance through selected incubators for proof of concept, prototype development, product trials and market entry.',
    benefits: ['Up to ₹20 Lakhs non-refundable grant for PoC / prototype', 'Up to ₹50 Lakhs via convertible debentures or debt for commercialization', 'Applied directly through 3 incubators on Startup India portal'],
    documents: ['DPIIT Recognition Certificate', 'Certificate of Incorporation (under 2 years)', 'Pitch deck with problem, solution & PoC milestones', 'Founder Aadhaar / PAN & 51%+ Indian shareholding proof', 'Itemised fund utilisation budget'],
    officialUrl: 'https://seedfund.startupindia.gov.in/',
    applySteps: ['Get DPIIT recognition on startupindia.gov.in', 'Select up to 3 active SISFS incubators matching your sector', 'Submit application with pitch deck and utilisation plan', 'Appear before Incubator Seed Management Committee (ISMC)'],
  },
  {
    id: 'birac_big',
    name: 'BIRAC Biotechnology Ignition Grant (BIG)',
    shortName: 'BIRAC BIG',
    ministry: 'Dept. of Biotechnology (DBT) / BIRAC',
    kind: 'grant',
    maxAmountLabel: 'Up to ₹50 Lakhs Non-Refundable Grant',
    maxAmountInr: 5_000_000,
    entityKinds: ['startup'],
    stages: ['idea', 'mvp', 'deeptech', 'social_impact'],
    sectors: ['health', 'bio', 'med', 'pharma', 'agri', 'clean', 'life', 'food', 'deep'],
    requiresDpiit: false,
    requiresUdyam: false,
    maxAgeYears: 5,
    summary: 'Supports innovative Biotech, HealthTech, MedTech, AgriTech and CleanTech ideas from proof-of-concept to validated prototype over 18 months.',
    benefits: ['Up to ₹50 Lakhs grant-in-aid (no equity dilution)', '18-month structured technical mentorship via BIG Partners', 'Access to wet labs, IP clinics and regulatory guidance'],
    documents: ['Detailed technical proposal & novelty claim', 'Company incorporation proof (< 5 years) or individual innovator ID', 'Lab / incubator affiliation letter (BIG Partner)', 'Milestone-based 18-month budget', 'Founder CV & technical team credentials'],
    officialUrl: 'https://birac.nic.in/',
    applySteps: ['Check the bi-annual BIG call window on birac.nic.in', 'Choose a BIG Partner incubator for proposal mentoring', 'Submit online technical & commercial proposal', 'Pitch to the Technical Expert Panel (TEP)'],
  },
  {
    id: 'meity_tide',
    name: 'MeitY TIDE 2.0 (Technology Incubation & Development)',
    shortName: 'MeitY TIDE 2.0',
    ministry: 'Ministry of Electronics & IT (MeitY)',
    kind: 'grant',
    maxAmountLabel: '₹4 Lakhs (EiR) to ₹7 Lakhs (Grant)',
    maxAmountInr: 700_000,
    entityKinds: ['startup'],
    stages: ['idea', 'mvp', 'deeptech'],
    sectors: ['tech', 'ai', 'saas', 'iot', 'fin', 'edu', 'health', 'agri', 'clean', 'software', 'it', 'hardware', 'deep'],
    requiresDpiit: false,
    requiresUdyam: false,
    maxAgeYears: 2,
    summary: 'Promotes tech entrepreneurship using emerging technologies (AI, IoT, Blockchain, Robotics) across MeitY-recognised incubators.',
    benefits: ['₹4 Lakhs Entrepreneur-in-Residence (EiR) for idea validation', '₹7 Lakhs Grant for MVP development and pilot testing', 'Cloud credits, lab access and industry connect'],
    documents: ['Pitch deck highlighting emerging tech component', 'Founder ID proof (PAN / Aadhaar)', 'MVP / wireframe or proof-of-concept demo', 'Incubator application form & fund usage plan'],
    officialUrl: 'https://msh.meity.gov.in/',
    applySteps: ['Visit MeitY Startup Hub (MSH) portal', 'Locate TIDE 2.0 incubators currently accepting cohorts', 'Submit EiR or Grant application with tech prototype brief'],
  },
  {
    id: 'nidhi_prayas',
    name: 'DST NIDHI-PRAYAS (Prototype Grant)',
    shortName: 'NIDHI-PRAYAS',
    ministry: 'Department of Science & Technology (DST)',
    kind: 'grant',
    maxAmountLabel: 'Up to ₹10 Lakhs Prototype Grant',
    maxAmountInr: 1_000_000,
    entityKinds: ['startup'],
    stages: ['idea', 'mvp', 'deeptech'],
    sectors: ['hardware', 'manufactur', 'ev', 'iot', 'robot', 'med', 'agri', 'clean', 'deep', 'energy'],
    requiresDpiit: false,
    requiresUdyam: false,
    maxAgeYears: 2,
    summary: 'Grant for converting innovative physical product / hardware ideas into working prototypes through PRAYAS Shala fab-labs.',
    benefits: ['Up to ₹10 Lakhs non-dilutive prototype fabrication grant', 'Access to 3D printing, CNC and testing machinery at PRAYAS Centres', '18-month execution window with technical mentors'],
    documents: ['Hardware / physical product design brief & BOM', 'Founder ID proof & Indian citizenship proof', 'Declaration of no prior commercial launch', 'Milestone plan & lab resource requirement'],
    officialUrl: 'https://www.nidhi-prayas.org/',
    applySteps: ['Identify a PRAYAS Centre (PC) in your region/domain', 'Submit idea application during open cohort call', 'Present engineering feasibility to the selection committee'],
  },
  {
    id: 'msme_innovative',
    name: 'MSME Innovative Scheme (Incubation & Idea Hackathon)',
    shortName: 'MSME Innovative',
    ministry: 'Ministry of Micro, Small & Medium Enterprises',
    kind: 'grant',
    maxAmountLabel: 'Up to ₹15 Lakhs per Approved Idea',
    maxAmountInr: 1_500_000,
    entityKinds: ['startup', 'business'],
    stages: ['idea', 'mvp', 'early_traction', 'msme', 'manufacturing', 'services_agency', 'social_impact'],
    sectors: [],
    requiresDpiit: false,
    requiresUdyam: true,
    maxAgeYears: null,
    summary: 'Supports innovative ideas from MSMEs, startups and entrepreneurs via Host Institutes (HIs) plus IP / design reimbursement.',
    benefits: ['Up to ₹15 Lakhs grant for developing and nurturing new ideas', 'Separate Design & IPR subsidy support (patent / trademark reimbursement)', 'Open to both startups and registered MSMEs'],
    documents: ['Udyam Registration Certificate (for MSMEs)', 'Idea / innovation note with commercial potential', 'Host Institute (HI) endorsement', 'Cost estimate & 12-month execution schedule'],
    officialUrl: 'https://innovative.msme.gov.in/',
    applySteps: ['Register on innovative.msme.gov.in and obtain Udyam if applicable', 'Select a nearby MSME Host Institute (HI)', 'Submit innovation proposal during open hackathon / cohort window'],
  },
  {
    id: 'cgtmse',
    name: 'CGTMSE Collateral-Free Credit Guarantee Scheme',
    shortName: 'CGTMSE',
    ministry: 'Ministry of MSME & SIDBI',
    kind: 'credit',
    maxAmountLabel: 'Collateral-Free Loan Guarantee up to ₹5 Crore',
    maxAmountInr: 50_000_000,
    entityKinds: ['startup', 'business'],
    stages: ['early_traction', 'growth', 'msme', 'manufacturing', 'trading_retail', 'services_agency', 'enterprise_export', 'franchise_expansion'],
    sectors: [],
    requiresDpiit: false,
    requiresUdyam: true,
    maxAgeYears: null,
    summary: 'Enables eligible MSMEs and revenue-stage startups to raise working capital or term loans from banks/NBFCs without third-party collateral.',
    benefits: ['Up to 75%–85% credit guarantee cover on loans up to ₹5 Crore', 'No collateral or third-party guarantee required', 'Reduced guarantee fee for women entrepreneurs & SC/ST/NER units'],
    documents: ['Udyam Registration Certificate', 'Detailed Project Report (DPR) & 3-year projections', 'GST certificate & last 12 months returns', 'Bank statements (12 months) & ITR / audited financials (2 years)', 'Entity KYC (PAN, CIN / Partnership deed, address proof)'],
    officialUrl: 'https://www.cgtmse.in/',
    applySteps: ['Prepare a bankable Detailed Project Report (DPR)', 'Apply through a CGTMSE Member Lending Institution (Bank / NBFC)', 'Lender evaluates viability and registers the guarantee cover with CGTMSE'],
  },
  {
    id: 'pmegp',
    name: 'PMEGP (PM Employment Generation Programme)',
    shortName: 'PMEGP',
    ministry: 'KVIC / Ministry of MSME',
    kind: 'subsidy',
    maxAmountLabel: '15%–35% Margin Money Subsidy (Projects up to ₹50L)',
    maxAmountInr: 5_000_000,
    entityKinds: ['business'],
    stages: ['msme', 'manufacturing', 'services_agency', 'trading_retail'],
    sectors: [],
    requiresDpiit: false,
    requiresUdyam: false,
    maxAgeYears: 2,
    summary: 'Credit-linked capital subsidy for setting up new micro enterprises in manufacturing (up to ₹50L) and services (up to ₹20L).',
    benefits: ['15%–25% subsidy in urban areas, 25%–35% in rural / special category areas', 'Covers machinery, equipment and initial working capital', 'Low promoter contribution (5%–10%)'],
    documents: ['Project Report & machinery quotations', 'Aadhaar, PAN & educational qualification certificate (8th pass for >₹10L mfg)', 'Special category / rural area certificate (if claiming higher subsidy)', 'Land / rent agreement for business premises'],
    officialUrl: 'https://www.kviconline.gov.in/pmegpeportal/',
    applySteps: ['Apply online on the KVIC PMEGP e-Portal', 'Application is verified by KVIC / DIC district office', 'Bank sanctions project loan and claims margin-money subsidy'],
  },
  {
    id: 'anic',
    name: 'Atal New India Challenge (ANIC — AIM, NITI Aayog)',
    shortName: 'ANIC',
    ministry: 'Atal Innovation Mission, NITI Aayog',
    kind: 'grant',
    maxAmountLabel: 'Up to ₹1 Crore Milestone Grant',
    maxAmountInr: 10_000_000,
    entityKinds: ['startup'],
    stages: ['mvp', 'early_traction', 'growth', 'deeptech', 'social_impact'],
    sectors: ['clean', 'energy', 'agri', 'health', 'med', 'edu', 'water', 'waste', 'mobility', 'ev', 'ai', 'space', 'deep'],
    requiresDpiit: true,
    requiresUdyam: false,
    maxAgeYears: null,
    summary: 'High-impact technology grant for productised solutions tackling national priorities (clean energy, mobility, medtech, agritech, circular economy).',
    benefits: ['Up to ₹1 Crore milestone-based grant funding', 'Handholding & commercialisation support through AIM partner network', 'Direct visibility to government procurement & pilot bodies'],
    documents: ['DPIIT certificate & Indian entity incorporation proof', 'Working prototype / TRL-4+ validation evidence', 'Problem-challenge fit & national scale roadmap', 'Audited / provisional financials & team profile'],
    officialUrl: 'https://aim.gov.in/',
    applySteps: ['Track active thematic challenges published on aim.gov.in', 'Submit online solution proposal with working prototype proof', 'Clear technical screening and final jury pitch'],
  },
];

export type EligibilityProfile = {
  entityKind: EntityKind;
  stage: string;
  sector: string;
  dpiitRegistered: boolean;
  udyamRegistered: boolean;
  ageBand: AgeBand;
};

export type GrantEvaluation = {
  scheme: GovtScheme;
  score: number;
  fit: 'high' | 'medium' | 'low';
  matched: string[];
  gaps: string[];
};

const ageYearsMax: Record<AgeBand, number> = { under_2: 1.5, '2_to_5': 4, over_5: 7 };

export function evaluateGrantEligibility(profile: EligibilityProfile, scheme: GovtScheme): GrantEvaluation {
  let score = 0;
  const matched: string[] = [];
  const gaps: string[] = [];

  if (scheme.entityKinds.includes(profile.entityKind)) {
    score += 30;
    matched.push(`Open to ${profile.entityKind === 'startup' ? 'Startups' : 'Businesses / MSMEs'}`);
  } else {
    gaps.push(`Designed primarily for ${scheme.entityKinds.map(k => k === 'startup' ? 'Startups' : 'Businesses / MSMEs').join(' & ')}`);
  }

  if (scheme.stages.includes(profile.stage)) {
    score += 25;
    matched.push('Matches your current stage / category');
  } else {
    gaps.push('Stage / category falls outside the primary target cohort');
  }

  const sectorClean = profile.sector.trim().toLowerCase();
  if (scheme.sectors.length === 0) {
    score += 20;
    matched.push('Sector-agnostic (open to all sectors)');
  } else if (sectorClean && scheme.sectors.some(k => sectorClean.includes(k))) {
    score += 20;
    matched.push(`Sector aligns (${profile.sector.trim()})`);
  } else {
    gaps.push(`Focuses on specific sectors (${scheme.sectors.slice(0, 5).join(', ')})`);
  }

  if (!scheme.requiresDpiit || profile.dpiitRegistered) {
    score += 10;
    if (scheme.requiresDpiit) matched.push('DPIIT recognition requirement met');
  } else {
    gaps.push('Requires DPIIT Startup India recognition (free online registration)');
  }

  if (!scheme.requiresUdyam || profile.udyamRegistered) {
    score += 8;
    if (scheme.requiresUdyam) matched.push('Udyam MSME registration met');
  } else {
    gaps.push('Requires Udyam MSME registration (free online certificate)');
  }

  if (scheme.maxAgeYears === null || ageYearsMax[profile.ageBand] <= scheme.maxAgeYears) {
    score += 7;
    if (scheme.maxAgeYears !== null) matched.push(`Within ${scheme.maxAgeYears}-year incorporation age limit`);
  } else {
    gaps.push(`Entity must be incorporated within the last ${scheme.maxAgeYears} years`);
  }

  const fit = score >= 75 ? 'high' : score >= 45 ? 'medium' : 'low';
  return { scheme, score, fit, matched, gaps };
}

export function rankSchemes(profile: EligibilityProfile, schemes: readonly GovtScheme[] = GOVT_SCHEMES): GrantEvaluation[] {
  return schemes.map(s => evaluateGrantEligibility(profile, s)).sort((a, b) => b.score - a.score);
}