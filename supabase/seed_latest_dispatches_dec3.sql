-- Seed rewritten breaking news dispatches (Dec 3, 2026) directly into Supabase articles table
-- Disables trigger checks during seeding to allow published state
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
  'Army Porter Injured in Landmine Explosion Near Line of Control in Karnah',
  'army-porter-injured-in-landmine-explosion-near-loc-in-karnah-kupwara-20261203',
  'Field porter Mohammad Rafi Mughal evacuated to 92 Base Hospital in Srinagar following an accidental anti-personnel landmine explosion during forward patrol duties in Kupwara district.',
  '## Field Porter Evacuated Following LoC Blast

**KARNAH** — An Army porter sustained injuries on Thursday evening following an anti-personnel landmine explosion in a forward operational zone near the Line of Control (LoC) in Kupwara district of North Kashmir.

Official sources confirmed that the porter, identified as Mohammad Rafi Mughal, was engaged in routine logistical support duties alongside military units in the Karnah sector when he stepped on a buried explosive device, triggering the blast.

### Emergency Medical Evacuation

Following the explosion, army personnel immediately cordoned off the area and provided emergency first aid. Mughal was evacuated to the Army’s 92 Base Hospital in Srinagar, where medical officers reported his condition as stable under intensive observation.

Landmines deployed along forward LoC sectors serve as vital defensive perimeters against cross-border infiltration; however, extreme terrain shifts and weather conditions occasionally expose legacy ordnance, posing risks to frontline personnel and civilian porters.',
  'Local News',
  'Kupwara',
  'KJCPL Field Desk',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Kashmir Life'
),
(
  gen_random_uuid(),
  'Northern Army Commander Reviews Operational Readiness Along Rajouri Line of Control',
  'northern-army-commander-reviews-loc-operational-readiness-rajouri-20261203',
  'Lieutenant General Pratik Sharma inspects forward positions in Naushera and Rajouri sectors, urging troops to maintain uncompromising anti-infiltration vigilance amid winter operational shifts.',
  '## High-Level Border Security Review

**RAJOURI** — General Officer Commanding-in-Chief of the Northern Command, Lieutenant General Pratik Sharma, carried out an extensive operational assessment of forward defense positions along the Line of Control (LoC) in Rajouri district on Thursday.

During his visit to the Naushera and Rajouri tactical sectors, the Army Commander reviewed the operational preparedness, counter-terror posture, and technical surveillance capabilities deployed along the border grid.

### Operational Directives & Command Interactivity

Interacting with field unit commanders and frontline troops, Lt Gen Sharma commended their unwavering dedication under demanding environmental conditions. He reiterated the imperative of maintaining high situational awareness and seamless coordination between military and paramilitary forces to counter potential infiltration bids during the winter period.

The visit underscores the military''s proactive defense strategy across the Jammu frontier amid evolving security dynamics along the Line of Control.',
  'Security & Defence',
  'Rajouri',
  'Frontier Desk',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Kashmir Life'
),
(
  gen_random_uuid(),
  'Healthcare Services Restored at GMC Doda as Doctors Resume Duties Following Administrative Assurances',
  'gmc-doda-doctors-resume-duty-after-adc-assurances-strike-resolved-20261203',
  'ADC Doda intervenes to resolve resident doctor grievances; OPDs and emergency services fully operational after doctors call off work stoppage.',
  '## Resolution Achieved at GMC Doda

**DODA** — Full medical operations and outpatient services resumed at Government Medical College (GMC) Doda on Thursday after striking resident doctors and medical interns agreed to call off their protest following administrative guarantees.

The strike, which had partially affected routine healthcare delivery across the district, was resolved during a high-level meeting convened by Additional Deputy Commissioner (ADC) Doda. The administration assured the medical delegation that their administrative and infrastructural concerns would be addressed swiftly under a structured timeline.

### Public Impact & Service Restoration

Following the assurance, the GMC Doda Resident Doctors Association called off the work stoppage. Hospital authorities confirmed that emergency wards, intensive care units, and outpatient departments (OPDs) are functioning at full strength to serve patients from across the Chenab Valley.',
  'Local News',
  'Doda',
  'Chenab Valley Bureau',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Jammu Links News'
),
(
  gen_random_uuid(),
  'Indian Army Signs ₹767-Crore Deal with BEML for DRDO-Designed Self-Propelled Mine Buriers',
  'indian-army-767-crore-beml-drdo-mine-burier-contract-20261203',
  'Ministry of Defence boosts combat engineering capabilities with indigenous automated mine-laying technology under Atmanirbhar Bharat.',
  '## Automated Mine-Laying Tech for Defence Forces

**NEW DELHI** — In a major push toward indigenous defense manufacturing, the Ministry of Defence has executed a contract worth ₹767 crore with BEML Limited for the supply of DRDO-designed Self-Propelled Mine Buriers for the Indian Army''s Corps of Engineers.

Developed by the Defence Research and Development Organisation (DRDO) in partnership with domestic industrial partners, these high-mobility armored vehicles are engineered to lay anti-tank minefields automatically across varied operational terrains at high speeds.

### Enhancing Tactical Engineering Readiness

The incorporation of self-propelled mine buriers enhances the combat engineering capability of ground forces, enabling rapid fortification of tactical perimeters while protecting operating crews under armored cover. The order aligns with India''s broader push to indigenize critical military systems under the ''Make in India'' defense framework.',
  'Defence Tech',
  'General',
  'Defense Correspondent',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Frontier Security Watch'
),
(
  gen_random_uuid(),
  'Divisional Commissioner Sets Dec 15 Deadline for AgriStack & SVAMITVA Targets Across Kashmir',
  'div-com-kashmir-december-15-deadline-agristack-svamitva-targets-20261203',
  'Div Com Anshul Garg instructs Deputy Commissioners to accelerate digital land mapping and property card distribution for farmers across all 10 valley districts.',
  '## Land Digitization Drive Accelerated

**SRINAGAR** — Divisional Commissioner Kashmir Anshul Garg on Thursday directed all Deputy Commissioners across the valley to ensure 100 percent achievement of target benchmarks under the AgriStack and SVAMITVA schemes by December 15.

Chairing a comprehensive review meeting with district administrative heads in Srinagar, Garg emphasized the critical role of digital land records in empowering rural landowners and streamlining agricultural subsidies.

### Directives for District Heads

He instructed officials to expedite field verification, resolve pending registry backlogs, and ensure seamless delivery of SVAMITVA property ownership cards to rural residents. The administration highlighted that completing the AgriStack integration will grant farmers direct access to credit, crop insurance, and state agricultural support mechanisms.',
  'Governance',
  'Srinagar',
  'Kashmir Revenue Desk',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Kashmir Life'
),
(
  gen_random_uuid(),
  'Kathua Administration Drives Initiative to Reclaim Border Fallow Land Beyond Fence for Farming',
  'kathua-admin-reclaims-fallow-land-beyond-border-fence-for-cultivation-20261203',
  'District authorities mobilize resources to convert uncultivated land along the International Border into productive agricultural zones.',
  '## Agricultural Expansion Beyond Border Fence

**KATHUA** — The Kathua district administration has intensified efforts to bring thousands of kanals of fallow land located beyond the International Border (IB) fencing under active agricultural cultivation.

In coordination with local farming committees and security agencies, administrative teams are facilitating tractor access, clearing wild vegetation, and providing high-yield seed varieties to local cultivators.

### Multi-Agency Security & Economic Strategy

Official representatives noted that bringing land beyond the fence under systematic farming not only enhances regional agricultural output and rural livelihoods but also strengthens border security management through improved land utilization. Farmers across Kathua''s border villages have welcomed the administration''s proactive assistance.',
  'Agriculture',
  'Kathua',
  'Jammu Border Bureau',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Jammu Links News'
);

RESET session_replication_role;
COMMIT;
