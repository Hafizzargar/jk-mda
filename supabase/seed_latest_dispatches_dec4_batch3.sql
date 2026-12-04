-- Seed rewritten news dispatches (Dec 4, 2026 Batch 3) into Supabase articles table
BEGIN;

SET session_replication_role = 'replica';

INSERT INTO public.articles (
  id,
  title,
  slug,
  excerpt,
  content,
  category,
  district,
  author_display_name,
  status,
  published_at,
  created_at,
  updated_at,
  source_name
) VALUES
(
  gen_random_uuid(),
  'Ramban-Banihal Twin-Tube Tunnel on NH-44 Set for Mid-December Operational Rollout',
  'ramban-banihal-twin-tube-tunnel-nh44-opening-december-20261204',
  'National Highways Authority of India prepares to commission the strategic twin-tube bypass tunnel, significantly reducing travel time between Jammu and Srinagar while bypassing landslide-prone stretches.',
  '## Strategic Highway Corridor Near Completion

**RAMBAN** — The highly anticipated twin-tube tunnel connecting Ramban and Banihal along the Jammu-Srinagar National Highway (NH-44) is slated for official operational commissioning during the third week of December, senior engineering officials confirmed on Friday.

Designed to bypass chronic landslide zones and shooting stone corridors near Marog and Digdole, the twin-tube infrastructure is expected to streamline civil transit, military logistics, and essential freight movement across the Chenab Valley.

### Travel Time & Safety Impact

Engineers from the National Highways Authority of India (NHAI) noted that final ventilation testing, emergency lighting installation, and safety trials are underway. Once open, the bypass will cut travel duration by nearly 45 minutes while eliminating major bottleneck bottlenecks along NH-44.',
  'Transit & Infrastructure',
  'Ramban',
  'Transit Telemetry Desk',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Kashmir Life'
),
(
  gen_random_uuid(),
  'Traffic Police Issues Highway Advisory Ahead of Widespread Snow & Rain Forecast Across J&K',
  'traffic-police-advisory-snowfall-rainfall-warning-december-4-5-20261204',
  'Commuters urged to avoid non-essential travel along NH-244, NH-44, and higher passes as MeT Department issues fresh precipitation alert for December 4 and 5.',
  '## Precautionary Travel Alert Issued

**SRINAGAR** — The Jammu and Kashmir Traffic Police has issued an urgent advisory asking commuters and commercial transport operators to refrain from undertaking journeys along higher elevation routes without confirming live road telemetry following a fresh snowfall forecast.

The Meteorological Department (MeT) predicted light-to-moderate snowfall across upper reaches—including Zojila, Sinthan Top, Pir Ki Gali, and Gurez—and widespread rain across valley plains on December 4 and 5.

### Trans-Himalayan Corridor Monitoring

Traffic control rooms reported that light snowfall has already commenced around higher passes. Security personnel and highway maintenance teams have been deployed with snow-clearing machinery at vulnerable sectors along NH-44 and NH-244.',
  'Local News',
  'Srinagar',
  'KJCPL Field Desk',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Kashmir Life'
),
(
  gen_random_uuid(),
  'EOW Arrests Shopian Consultancy Owner in ₹36-Lakh Medical Seat Fraud',
  'eow-kashmir-arrests-education-consultancy-owner-mbbs-seat-fraud-20261204',
  'Crime Branch Kashmir apprehends consultancy operator Fayaz Ahmad Rather for defrauding a parent under false promises of securing an MBBS admission at ASCOMS Sidhra.',
  '## Crime Branch Enforcement Action

**SRINAGAR/SHOPIAN** — The Economic Offences Wing (EOW) of the Crime Branch Jammu & Kashmir has arrested an education consultancy owner accused of defrauding a resident of ₹36 lakh under the pretext of securing an MBBS seat for his ward.

The accused, identified as Fayaz Ahmad Rather (alias Fayaz International), a resident of Shopian district, was taken into custody following detailed financial investigations confirming fraudulent transactions and fabricated admission commitments at ASCOMS Sidhra in Jammu.

### Legal & Investigative Procedure

Officials stated that a formal case has been registered under relevant sections of law, with bank accounts linked to the operation frozen. Crime Branch authorities advised parents and students to verify institutional admission channels through official university counseling boards.',
  'Local News',
  'Shopian',
  'Crime & Justice Desk',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Kashmir Life'
),
(
  gen_random_uuid(),
  'Vanishing Heritage: Official Data Highlights Sharp Decline in Kashmir Traditional Artisan Workforce',
  'kashmirs-vanishing-crafts-official-figures-reveal-artisan-shortage-20261204',
  'Government surveys reveal an alarming drop in active practitioners of traditional Kashmiri crafts, including Pashmina weaving, papier-mâché, and walnut woodcarving.',
  '## Preserving Traditional Kashmir Handicrafts

**SRINAGAR** — Official survey figures published by the Handicrafts and Handloom Department reveal a sharp generational decline in Kashmir’s traditional artisan workforce, raising preservation concerns for iconic heritage crafts.

The report highlights that younger generations are increasingly turning away from labor-intensive crafts like Pashmina hand-spinning, carpet knotting, papier-mâché, and relief woodcarving due to wage disparities and market competition from automated machine imitations.

### Policy Intervention Needed

Craft guilds and cultural preservationists have urged the administration to establish minimum support pricing, direct artisan pension schemes, and GI-certified digital marketplaces to secure sustainable livelihoods for traditional master craftsmen.',
  'Culture & Economy',
  'Srinagar',
  'Culture Bureau',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Greater Kashmir'
),
(
  gen_random_uuid(),
  'Ladakh Holds First Simultaneous LAHDC Elections Across Eight Hill Council Constituencies',
  'ladakh-first-simultaneous-lahdc-elections-eight-councils-20261204',
  'Autonomous Hill Development Councils across Leh and Kargil conduct synchronized local democratic elections following institutional reorganization.',
  '## Democratic Governance Milestone in Ladakh

**LEH** — In a landmark democratic exercise, the Union Territory of Ladakh conducted its first simultaneous elections across eight constituencies for the Ladakh Autonomous Hill Development Councils (LAHDC) in Leh and Kargil on Friday.

Polling stations across high-altitude settlements recorded steady voter turnout as citizens cast their ballots to elect regional representatives responsible for local land, development, and cultural resource governance.

### Community Participation & Logistics

Election officials confirmed that polling materials and EVM units were deployed to remote highland hamlets, including Changthang and Zanskar, via special all-terrain transport networks to ensure inclusive voting access across the UT.',
  'Governance',
  'Leh',
  'Ladakh Bureau',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Asianet News'
),
(
  gen_random_uuid(),
  'Academic Study Warns AI Agents Accelerating Automated Mass Surveillance & Public Profiling',
  'ai-enables-mass-surveillance-profiling-study-warns-20261204',
  'Researchers warn that autonomous artificial intelligence tools are eroding traditional privacy boundaries by automating large-scale data aggregation.',
  '## Privacy Research & Digital Rights Warning

**GENEVA/WASHINGTON** — A comprehensive academic study published by digital rights researchers warns that autonomous artificial intelligence agents are enabling unprecedented levels of mass surveillance and automated public profiling.

The report details how LLM-driven web crawlers and facial recognition synthesis are eliminating "practical obscurity"—the historical friction that rendered continuous surveillance impractical for state and corporate entities.

### Policy & Regulatory Call

Civil liberties organizations have urged international regulatory bodies to establish strict algorithmic transparency laws and ban non-consensual biometric and behavioural data harvesting by commercial AI networks.',
  'Tech & Security',
  'General',
  'Global Desk',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Al Jazeera'
);

RESET session_replication_role;

COMMIT;
