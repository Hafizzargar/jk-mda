-- Seed rewritten news dispatches (Dec 4, 2026 Batch 4) into Supabase articles table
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
  '36 Hospitals Across J&K to Receive 4x4 All-Terrain Ambulances for Winter Snow Emergency Care',
  '36-jk-hospitals-4x4-ambulances-kangan-sonamarg-snowbound-20261204',
  'Specialized four-wheel-drive emergency vehicles deployed under NHM to ensure uninterrupted medical evacuations in snowbound sectors including Kangan, Sonamarg, Gurez, and Machil.',
  '## Specialized All-Terrain Emergency Fleet Deployed

**GANDERBAL/KANGAN** — In a major boost to winter healthcare preparedness across Jammu and Kashmir, 36 health facilities in snowbound high-altitude sectors—including Primary Health Centres in Sonamarg, Baba Nagri, and Waliwar in Ganderbal district—are set to receive specialized 4x4 all-terrain ambulances.

The deployment, executed under the National Health Mission (NHM) J&K in partnership with the 108/102 emergency ambulance network operator BVG, aims to prevent weather-induced healthcare disruptions during heavy winter snowfall.

### Ensuring Critical Patient Evacuation

Conventional rear-wheel ambulances routinely struggle on ice-covered mountain passes. The 4x4 vehicles are specifically engineered to navigate snowbound roads, facilitating the rapid transfer of critically ill patients, pregnant women, and accident victims from remote belts such as Sonamarg, Gurez, Machil, and the higher reaches of Baramulla and Poonch.',
  'Local News',
  'Ganderbal',
  'KJCPL Field Desk',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Greater Kashmir'
),
(
  gen_random_uuid(),
  'Motorcyclist Succumbs to Fatal Road Accident Injuries in Poonch’s Manganad Sector',
  'motorcyclist-killed-road-accident-manganad-poonch-20261204',
  'Rajiv Sharma of Jhulass passes away at District Hospital Poonch following a fatal motorcycle crash along the Jhulass-Poonch road link.',
  '## Fatal Traffic Mishap Investigated in Poonch

**POONCH** — A young motorcyclist lost his life on Friday following a severe road accident in the Manganad area of Poonch district, local police officials confirmed.

The deceased was identified as Rajiv Sharma, son of Mangat Ram Sharma, a resident of Jhulass, Poonch. According to police reports, Sharma was riding his motorcycle (registration JK12C-1217) from Jhulass toward Poonch town when he met with a fatal crash near Manganad.

### Legal Investigation Initiated

Immediately after the collision, local residents and police rushed the victim to District Hospital Poonch for emergency treatment. Despite intensive resuscitation efforts by attending doctors, Sharma succumbed to internal injuries. Poonch Police Station has registered a case and initiated formal investigation procedures.',
  'Local News',
  'Poonch',
  'Pir Panjal Bureau',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Greater Kashmir'
),
(
  gen_random_uuid(),
  'Srinagar Municipal Corporation Issues Public Advisory Ahead of Forecasted Winter Snowstorm',
  'smc-issues-snow-preparedness-advisory-srinagar-winter-20261204',
  'SMC deploys snow-clearing machinery and field teams across major arterial routes, urging citizens to avoid roadside parking to ensure smooth municipal operations.',
  '## Civic Mobilization in Srinagar Capital

**SRINAGAR** — In anticipation of the season’s first major spell of snowfall, the Srinagar Municipal Corporation (SMC) has issued a comprehensive public advisory, deploying heavy snow-clearing machinery and dedicated field crews across the summer capital.

SMC officials confirmed that priority routing has been designated for hospital access roads, emergency corridors, power substations, and essential public supply centers across all municipal zones.

### Parking & Public Clearance Guidelines

The advisory urges vehicle owners to avoid parking along narrow lanes, main roads, and intersections to prevent obstructing heavy snow plows. Citizens and shopkeepers have also been requested to maintain clear footpaths and refrain from shoveling snow directly onto public drainage channels.',
  'Local News',
  'Srinagar',
  'Capital Bureau',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Rising Kashmir'
),
(
  gen_random_uuid(),
  'Bitcoin Drops Over 11% Following NSA & Tech Sector Warnings on AI Threat to Legacy Encryption',
  'bitcoin-drops-11-percent-ai-encryption-security-warnings-20261204',
  'Cryptocurrency markets hit two-year lows as US security agencies and leading tech firms urge organizations to adopt post-quantum and AI-resistant cryptographic standards.',
  '## Global Crypto Market Sell-Off

**NEW YORK/SINGAPORE** — Global cryptocurrency markets experienced a sharp downturn on Thursday, with Bitcoin plunging over 11 percent to a two-year low amidst escalating security warnings regarding artificial intelligence capabilities.

The sell-off was triggered by joint advisories from the US National Security Agency (NSA) and top technology enterprises, urging financial and sovereign entities to transition rapidly toward advanced post-quantum encryption protocols to counter AI-driven cryptographic analysis.

### Institutional Investor Reaction

Market analysts noted that security advisories highlighting vulnerability in legacy cryptographic keys generated widespread institutional risk aversion, triggering automated liquidations across digital asset exchanges.',
  'Tech & Economy',
  'General',
  'Global Markets Desk',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'South China Morning Post'
),
(
  gen_random_uuid(),
  'UN Security Council Urges Iran to Respect Freedom of Navigation Through Strait of Hormuz',
  'un-security-council-urges-iran-navigation-strait-of-hormuz-20261204',
  'International delegates call for de-escalation along strategic oil transit corridor following naval mine incidents and commercial vessel threats.',
  '## Maritime Security Mandate at UN

**UNITED NATIONS** — Members of the UN Security Council issued a joint appeal on Friday calling on Iranian maritime forces to respect international law and guarantee unhindered freedom of navigation through the Strait of Hormuz.

The diplomatic directive follows recent reports from regional naval authorities regarding commercial oil tankers encountering sea mines and naval friction along critical shipping lanes linking Persian Gulf energy exporters to global markets.

### Protecting Global Energy Supply

Delegates emphasized that the Strait of Hormuz accounts for nearly twenty percent of global petroleum transit, warning that military escalation or commercial interference threatens global maritime stability and energy security.',
  'International',
  'General',
  'Diplomatic Desk',
  'published',
  NOW(),
  NOW(),
  NOW(),
  'Iran International'
),
(
  gen_random_uuid(),
  'Salvadoran Stabilisation Forces Capture Key Power & Coastguard Infrastructure from Gangs in Haiti',
  'salvadoran-troops-capture-power-coastguard-infrastructure-haiti-20261204',
  'International security forces assist Haitian national units in retaking critical public utilities and maritime infrastructure in Port-au-Prince.',
  '## International Security Operations in Haiti

**PORT-AU-PRINCE** — Specialized Salvadoran military units operating under the international stabilization mandate assisted Haitian security forces on Thursday in recapturing a strategic power facility and coastguard headquarters previously occupied by armed gangs in Port-au-Prince.

The joint tactical operation successfully dislodged armed cartel factions from key maritime and utility infrastructure, restoring municipal authority over critical power generation and coastal surveillance zones.

### Securing Public Infrastructure

Haitian officials hailed the recapture of the coastguard base as a pivotal step toward restoring maritime border control and preventing illicit arms trafficking along the capital’s shoreline.',
  'International',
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
