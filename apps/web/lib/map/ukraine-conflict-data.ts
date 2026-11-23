// Comprehensive geographic coordinates and timeline dataset for Russia–Ukraine War (Feb 2022 – Nov 2026)

export interface MultiSourceWires {
  bbc: string;
  aljazeera: string;
  ukrainianWire: string;
  russianWire: string;
}

export interface TacticalAsset {
  kind: 'airplane' | 'tank' | 'tanker_ship' | 'missile';
  label: string;
  originName?: string;
  targetName?: string;
  from?: { lat: number; lng: number };
  to?: { lat: number; lng: number };
}

export interface ConflictEvent {
  id: string;
  date: string; // YYYY-MM-DD
  formattedDate: string;
  title: string;
  location: string;
  lat: number;
  lng: number;
  type: 'russian_strike' | 'ground_operation' | 'ukrainian_strike' | 'disputed_other';
  description: string;
  strategicSignificance: string;
  weaponsUsed?: string;
  verifiedSource?: string;
  tacticalAsset?: TacticalAsset;
  multiSourceWires?: MultiSourceWires;
}

export interface TerritoryKeyframe {
  date: string; // YYYY-MM-DD
  occupiedPercentage: number;
  description: string;
  // SVG polygon path data representing Russian controlled/occupied territory
  polygonPath: string;
}

// Map bounds calibrated for broad strategic view including Moscow, Kursk, Poland, Belarus, Ukraine & Black Sea
// Longitude: 21.0 to 41.0 (West to East)
// Latitude: 43.8 to 55.8 (South to North)
export const MAP_GEO_BOUNDS = {
  minLng: 21.0,
  maxLng: 41.0,
  minLat: 43.8,
  maxLat: 55.8,
  svgWidth: 900,
  svgHeight: 520,
};

export function geoToSvgCoords(lng: number, lat: number): { x: number; y: number } {
  const { minLng, maxLng, minLat, maxLat, svgWidth, svgHeight } = MAP_GEO_BOUNDS;
  const x = ((lng - minLng) / (maxLng - minLng)) * svgWidth;
  // Invert Y because SVG coordinates go top-to-bottom
  const y = ((maxLat - lat) / (maxLat - minLat)) * svgHeight;
  return {
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
  };
}

// Major cities and strategic hubs
export interface MapCity {
  name: string;
  lat: number;
  lng: number;
  country: 'Ukraine' | 'Russia' | 'Belarus' | 'Poland';
  isCapital?: boolean;
}

export const MAP_CITIES: MapCity[] = [
  { name: 'Moscow', lat: 55.7558, lng: 37.6173, country: 'Russia', isCapital: true },
  { name: 'Kursk', lat: 51.7304, lng: 36.1927, country: 'Russia' },
  { name: 'Kyiv', lat: 50.4501, lng: 30.5234, country: 'Ukraine', isCapital: true },
  { name: 'Kharkiv', lat: 49.9935, lng: 36.2304, country: 'Ukraine' },
  { name: 'Dnipro', lat: 48.4647, lng: 35.0407, country: 'Ukraine' },
  { name: 'Zaporizhzhia', lat: 47.8388, lng: 35.1396, country: 'Ukraine' },
  { name: 'Donetsk', lat: 48.0159, lng: 37.8028, country: 'Ukraine' },
  { name: 'Mariupol', lat: 47.0951, lng: 37.5494, country: 'Ukraine' },
  { name: 'Kherson', lat: 46.6354, lng: 32.6169, country: 'Ukraine' },
  { name: 'Odesa', lat: 46.4825, lng: 30.7233, country: 'Ukraine' },
  { name: 'Sevastopol', lat: 44.6160, lng: 33.5224, country: 'Ukraine' },
  { name: 'Lviv', lat: 49.8397, lng: 24.0297, country: 'Ukraine' },
];

// Chronological War Events from 24 Feb 2022 to Nov 2026
export const CONFLICT_EVENTS: ConflictEvent[] = [
  {
    id: 'ev-1',
    date: '2022-02-24',
    formattedDate: '24 Feb 2022',
    title: 'Full-Scale Invasion Launched',
    location: 'Nationwide (Kyiv, Kharkiv, Chernihiv, Kherson)',
    lat: 50.4501,
    lng: 30.5234,
    type: 'russian_strike',
    description: 'Russian armed forces launched a massive multi-axis invasion of Ukraine following missile strikes on airfields and military headquarters across Kyiv, Kharkiv, and Dnipro.',
    strategicSignificance: 'Commenced the largest armed conflict in Europe since World War II, triggering global emergency sessions and sanctions.',
    weaponsUsed: 'Kalibr cruise missiles, Iskander-M ballistic missiles, Su-34 strike aircraft',
    verifiedSource: 'UN Security Council Dispatches / ISW',
  },
  {
    id: 'ev-2',
    date: '2022-02-25',
    formattedDate: '25 Feb 2022',
    title: 'Battle of Hostomel / Antonov Airport',
    location: 'Hostomel, Kyiv Oblast',
    lat: 50.5969,
    lng: 30.1983,
    type: 'ground_operation',
    description: 'Russian VDV airborne assault brigades attempted to establish an airbridge northwest of Kyiv. Ukrainian mechanized forces engaged in fierce urban warfare, destroying the runway.',
    strategicSignificance: 'Decisively thwarted the rapid decapitation strike against Kyiv, forcing Russian forces into a stalled logistical convoy.',
    weaponsUsed: 'Ka-52 Alligator helicopters, Stugna-P ATGM, artillery',
    verifiedSource: 'General Staff of AFU / Military Intelligence',
  },
  {
    id: 'ev-3',
    date: '2022-03-02',
    formattedDate: '02 Mar 2022',
    title: 'Russian Forces Capture Kherson City',
    location: 'Kherson, Southern Front',
    lat: 46.6354,
    lng: 32.6169,
    type: 'ground_operation',
    description: 'Russian motorized units surging from the Crimean peninsula crossed the Antonivsky Bridge and occupied Kherson, the first major regional capital to fall.',
    strategicSignificance: 'Secured the North Crimean Canal freshwater supply and established a staging ground for thrusts toward Mykolaiv and Odesa.',
    weaponsUsed: 'T-72B3 tanks, BTR-82A APCs',
    verifiedSource: 'Kherson Regional State Administration',
  },
  {
    id: 'ev-4',
    date: '2022-03-04',
    formattedDate: '04 Mar 2022',
    title: 'Zaporizhzhia Nuclear Plant Seized',
    location: 'Enerhodar, Zaporizhzhia Oblast',
    lat: 47.5097,
    lng: 34.5828,
    type: 'disputed_other',
    description: 'Russian troops captured Europe’s largest nuclear power station (6 reactors) following an armored assault that set fire to a training building.',
    strategicSignificance: 'Triggered immediate worldwide nuclear safety alerts and continuous IAEA monitoring missions over reactor cooling safety.',
    weaponsUsed: 'Heavy armor, RPGs, autocannon fire',
    verifiedSource: 'IAEA Bulletin / State Nuclear Regulatory Inspectorate',
  },
  {
    id: 'ev-lviv-yavoriv',
    date: '2022-03-13',
    formattedDate: '13 Mar 2022',
    title: 'Yavoriv Military Training Center Strike',
    location: 'Lviv Oblast (Yavoriv Base)',
    lat: 49.8397,
    lng: 24.0297,
    type: 'russian_strike',
    description: 'Russian strategic bombers fired over 30 air-launched cruise missiles from the Black and Azov Seas at the International Center for Peacekeeping and Security near Lviv.',
    strategicSignificance: 'Brought long-range kinetic strikes within 25 km of the Polish NATO border, testing Western resolve and targeting foreign volunteer training facilities.',
    weaponsUsed: 'Kh-101 and Kh-555 air-launched cruise missiles',
    verifiedSource: 'Lviv Regional Military Administration / Reuters',
  },
  {
    id: 'ev-5',
    date: '2022-03-16',
    formattedDate: '16 Mar 2022',
    title: 'Mariupol Drama Theater Strike',
    location: 'Mariupol, Donetsk Oblast',
    lat: 47.0958,
    lng: 37.5494,
    type: 'russian_strike',
    description: 'A laser-guided aerial bomb destroyed the Donetsk Regional Drama Theatre in central Mariupol where hundreds of civilians and children had sought shelter.',
    strategicSignificance: 'Marked one of the deadliest single civilian casualty incidents in the siege of Mariupol, highlighted by international war crimes prosecutors.',
    weaponsUsed: 'FAB-500 aerial high-explosive bombs',
    verifiedSource: 'Amnesty International / OSCE Special Monitoring',
  },
  {
    id: 'ev-6',
    date: '2022-04-02',
    formattedDate: '02 Apr 2022',
    title: 'Northern Front Liberation & Bucha',
    location: 'Kyiv / Chernihiv / Sumy Oblasts',
    lat: 50.5489,
    lng: 30.2208,
    type: 'ukrainian_strike',
    description: 'Ukrainian armed forces officially liberated all settlements in Kyiv, Chernihiv, and Sumy oblasts as Russian forces conducted an operational withdrawal to Belarus.',
    strategicSignificance: 'Saved the Ukrainian capital and shattered the narrative of a quick regime change, shifting the entire war focus to Donbas.',
    weaponsUsed: 'Artillery, NLAW, Javelin, Bayraktar TB2 drones',
    verifiedSource: 'Ministry of Defence of Ukraine',
  },
  {
    id: 'ev-7',
    date: '2022-04-14',
    formattedDate: '14 Apr 2022',
    title: 'Sinking of Flagship Moskva',
    location: 'Black Sea (off Snake Island)',
    lat: 45.3167,
    lng: 30.9167,
    type: 'ukrainian_strike',
    description: 'The Russian Black Sea Fleet flagship, missile cruiser Moskva, was struck by two Ukrainian R-360 Neptune anti-ship missiles and subsequently sank.',
    strategicSignificance: 'The largest warship lost in combat since 1982. Crippled Russian air-defense umbrella in the western Black Sea and ended threats of an amphibious landing on Odesa.',
    weaponsUsed: 'R-360 Neptune coastal defense cruise missiles',
    verifiedSource: 'Pentagon Briefing / Russian Defense Ministry Statement',
  },
  {
    id: 'ev-8',
    date: '2022-05-20',
    formattedDate: '20 May 2022',
    title: 'Fall of Azovstal & Mariupol',
    location: 'Mariupol, Sea of Azov Coast',
    lat: 47.0986,
    lng: 37.5925,
    type: 'ground_operation',
    description: 'The nearly three-month siege of the Azovstal Iron and Steel Works ended after remaining Ukrainian defenders received orders from high command to surrender.',
    strategicSignificance: 'Completed Russia’s land bridge connecting mainland Russia through the Donbas directly to occupied Crimea.',
    weaponsUsed: 'Heavy siege artillery, Tu-22M3 strategic bombers, bunker busters',
    verifiedSource: 'ICRC Dispatches / AFU General Staff',
  },
  {
    id: 'ev-9',
    date: '2022-06-30',
    formattedDate: '30 Jun 2022',
    title: 'Liberation of Snake Island',
    location: 'Snake Island, Black Sea',
    lat: 45.2550,
    lng: 30.2031,
    type: 'ukrainian_strike',
    description: 'Following relentless Ukrainian artillery and precision drone strikes, Russian occupying forces abandoned Snake Island, declaring a "goodwill gesture".',
    strategicSignificance: 'Reopened critical commercial sea lanes leading to the UN-brokered Black Sea Grain Initiative.',
    weaponsUsed: 'Bohdana self-propelled howitzer, CAESAR, Bayraktar TB2',
    verifiedSource: 'Ukrainian Operational Command South',
  },
  {
    id: 'ev-10',
    date: '2022-07-03',
    formattedDate: '03 Jul 2022',
    title: 'Severodonetsk & Lysychansk Fall',
    location: 'Severodonetsk / Lysychansk, Luhansk Oblast',
    lat: 48.9481,
    lng: 38.4900,
    type: 'ground_operation',
    description: 'Ukrainian forces carried out a tactical withdrawal from Lysychansk, yielding control of the final urban stronghold in Luhansk Oblast after brutal street fighting.',
    strategicSignificance: 'Gave Russian forces temporary de facto control over nearly 100% of Luhansk Oblast, completing their second strategic war objective.',
    weaponsUsed: 'TOS-1A thermobaric launchers, 152mm heavy artillery barrage',
    verifiedSource: 'ISW Conflict Monitoring',
  },
  {
    id: 'ev-11',
    date: '2022-09-10',
    formattedDate: '10 Sep 2022',
    title: 'Kharkiv Lightning Counteroffensive',
    location: 'Izyum / Balakliya / Kupyansk, Kharkiv Oblast',
    lat: 49.2081,
    lng: 37.2800,
    type: 'ukrainian_strike',
    description: 'Ukrainian forces orchestrated a rapid mechanized breakthrough east of Kharkiv, liberating over 6,000 square kilometers and the railway hub of Kupyansk within days.',
    strategicSignificance: 'Forced a disorderly Russian retreat, captured massive vehicle stockpiles, and permanently protected Kharkiv from ground siege.',
    weaponsUsed: 'M142 HIMARS, M270 MLRS, rapid armored humvee spearheads',
    verifiedSource: 'Ministry of Defence of Ukraine / ISW',
  },
  {
    id: 'ev-12',
    date: '2022-10-08',
    formattedDate: '08 Oct 2022',
    title: 'Crimean (Kerch) Bridge Explosion',
    location: 'Kerch Strait, Crimea',
    lat: 45.3000,
    lng: 36.5126,
    type: 'ukrainian_strike',
    description: 'A truck bomb detonated on the road span of the Kerch Strait Bridge, collapsing two sections of roadway and igniting an adjacent oil train on the railway bridge.',
    strategicSignificance: 'Inflicted severe psychological and logistical disruption on Russian southern resupply lines directly to Kherson and Zaporizhzhia.',
    weaponsUsed: 'Improvised high-yield explosive vehicle / Maritime sabotage',
    verifiedSource: 'SBU Intelligence Reports / Russian TASS Agency',
  },
  {
    id: 'ev-13',
    date: '2022-10-10',
    formattedDate: '10 Oct 2022',
    title: 'Winter Grid Strikes Begin',
    location: 'Kyiv, Lviv, Dnipro, Odesa Energy Substations',
    lat: 50.4501,
    lng: 30.5234,
    type: 'russian_strike',
    description: 'Russia initiated a systematic nationwide missile and drone campaign targeting electrical transformers and thermal plants to freeze Ukrainian infrastructure.',
    strategicSignificance: 'Disrupted up to 50% of Ukraine’s national power grid, accelerating Western deliveries of Patriot and NASAMS air defense systems.',
    weaponsUsed: 'Kh-101, Kalibr, Shahed-136 loitering munitions',
    verifiedSource: 'Ukrenergo Dispatcher Logs',
  },
  {
    id: 'ev-14',
    date: '2022-11-11',
    formattedDate: '11 Nov 2022',
    title: 'Liberation of Kherson City',
    location: 'Kherson City, West Bank of Dnipro',
    lat: 46.6354,
    lng: 32.6169,
    type: 'ukrainian_strike',
    description: 'Ukrainian troops entered central Kherson to jubilant crowds after precision HIMARS strikes severed Russian supply lines, forcing General Surovikin to order a retreat.',
    strategicSignificance: 'The only regional capital captured by Russia since Feb 2022 was regained by Ukraine, establishing the Dnipro River as a formidable defensive natural barrier.',
    weaponsUsed: 'M31 GMLRS (HIMARS), 155mm Excalibur artillery',
    verifiedSource: 'Presidency of Ukraine / Reuters Ground Bureau',
  },
  {
    id: 'ev-15',
    date: '2023-01-14',
    formattedDate: '14 Jan 2023',
    title: 'Dnipro Apartment Missile Strike',
    location: 'Dnipro City, Dnipropetrovsk Oblast',
    lat: 48.4647,
    lng: 35.0407,
    type: 'russian_strike',
    description: 'A Russian Kh-22 anti-ship supersonic missile struck a 9-story residential apartment block on Naberezhna Peremohy Street, collapsing multiple entryways and killing 46 civilians.',
    strategicSignificance: 'Highlighted the extreme inaccuracy of heavy Soviet anti-ship missiles deployed against densely populated urban centers.',
    weaponsUsed: 'Kh-22 heavy anti-ship supersonic missile',
    verifiedSource: 'State Emergency Service of Ukraine',
  },
  {
    id: 'ev-16',
    date: '2023-05-21',
    formattedDate: '21 May 2023',
    title: 'Battle of Bakhmut Concludes',
    location: 'Bakhmut, Donetsk Oblast',
    lat: 48.5987,
    lng: 38.0008,
    type: 'ground_operation',
    description: 'After 10 months of urban meatgrinder combat, Wagner PMC forces took control of the western ruins of Bakhmut, before handing positions over to regular Russian military units.',
    strategicSignificance: 'The bloodiest single battle of the war, resulting in tens of thousands of casualties and laying the groundwork for the Wagner rebellion.',
    weaponsUsed: 'Mass human-wave infantry assaults, glide bombs, heavy thermobarics',
    verifiedSource: 'ISW Comprehensive Battle Analysis',
  },
  {
    id: 'ev-17',
    date: '2023-06-06',
    formattedDate: '06 Jun 2023',
    title: 'Kakhovka Dam Destruction',
    location: 'Nova Kakhovka, Kherson Oblast',
    lat: 46.7761,
    lng: 33.3719,
    type: 'disputed_other',
    description: 'The internal machine hall of the Kakhovka Hydroelectric Dam was breached by explosives, releasing 18 cubic kilometers of water into the lower Dnipro floodplain.',
    strategicSignificance: 'Flooded dozens of towns, drained the Kakhovka Reservoir supplying cooling water to Zaporizhzhia Nuclear Plant, and blocked Ukrainian river assaults.',
    weaponsUsed: 'Internal structural demolition charges',
    verifiedSource: 'UN Office for the Coordination of Humanitarian Affairs',
  },
  {
    id: 'ev-18',
    date: '2023-06-08',
    formattedDate: '08 Jun 2023',
    title: 'Southern Counteroffensive Launched',
    location: 'Robotyne / Orikhiv / Velyka Novosilka, Zaporizhzhia',
    lat: 47.4478,
    lng: 35.8397,
    type: 'ground_operation',
    description: 'Western-trained Ukrainian brigades equipped with Leopard 2 tanks and Bradley IFVs pushed into heavily fortified Russian defensive lines (the Surovikin Line).',
    strategicSignificance: 'Encountered dense minefields (up to 5 mines per square meter), turning the campaign into a grueling positional attrition contest.',
    weaponsUsed: 'Leopard 2A6, M2A2 Bradley, JDAM-ER, Ka-52 anti-tank missiles',
    verifiedSource: 'Royal United Services Institute (RUSI)',
  },
  {
    id: 'ev-19',
    date: '2023-09-22',
    formattedDate: '22 Sep 2023',
    title: 'Sevastopol Naval HQ Storm Shadow Strike',
    location: 'Sevastopol, Crimea',
    lat: 44.6160,
    lng: 33.5224,
    type: 'ukrainian_strike',
    description: 'Ukrainian Air Force Su-24 bombers fired Storm Shadow / SCALP-EG cruise missiles directly into the Black Sea Fleet Headquarters building during a staff meeting.',
    strategicSignificance: 'Forced the Russian Navy to withdraw majority of its major surface combatants and submarines from Sevastopol to Novorossiysk.',
    weaponsUsed: 'Storm Shadow / SCALP-EG stealth cruise missiles',
    verifiedSource: 'UK Ministry of Defence Intelligence Briefing',
  },
  {
    id: 'ev-20',
    date: '2024-02-17',
    formattedDate: '17 Feb 2024',
    title: 'Fall of Avdiivka Stronghold',
    location: 'Avdiivka, Donetsk Front',
    lat: 48.1368,
    lng: 37.7497,
    type: 'ground_operation',
    description: 'Following four months of continuous frontal and flank assaults supported by hundreds of KAB guided glide bombs, Russian forces captured the Avdiivka Coke Plant and town.',
    strategicSignificance: 'Eliminated Ukraine’s primary fortified bastion protecting the outskirts of occupied Donetsk since 2014, opening an axis toward Pokrovsk.',
    weaponsUsed: 'UMPK-equipped glide bombs, Su-34 salvos, TOS-2',
    verifiedSource: 'Commander-in-Chief Oleksandr Syrskyi Official Order',
  },
  {
    id: 'ev-21',
    date: '2024-03-22',
    formattedDate: '22 Mar 2024',
    title: 'Dnipro Hydroelectric Plant Struck',
    location: 'Zaporizhzhia, Dnipro River',
    lat: 47.8686,
    lng: 35.0886,
    type: 'russian_strike',
    description: 'Eight Russian cruise and ballistic missiles struck DniproHES (HPP-1 and HPP-2), disabling Ukraine’s largest hydroelectric dam turbine rooms.',
    strategicSignificance: 'Inflicted severe base-load generation deficits across southern and central Ukraine, precipitating nationwide planned blackouts.',
    weaponsUsed: 'Kh-101, Kh-47M2 Kinzhal hypersonic missiles',
    verifiedSource: 'Ukrhydroenergo Official Incident Report',
  },
  {
    id: 'ev-lviv-grid',
    date: '2024-03-24',
    formattedDate: '24 Mar 2024',
    title: 'Lviv Western Energy Grid & Storage Struck',
    location: 'Lviv Region (Stryi / Western Hub)',
    lat: 49.8397,
    lng: 24.0297,
    type: 'russian_strike',
    description: 'A barrage of 20 cruise missiles and Shahed drones targeted critical underground gas storage and electrical substations in the Lviv region, triggering emergency alerts and power stabilization.',
    strategicSignificance: 'Targeted Ukraine’s vast western underground natural gas storage facilities used by European trading partners.',
    weaponsUsed: 'Kinzhal hypersonic missiles, Kh-101 cruise missiles, Shahed-136 drones',
    verifiedSource: 'Naftogaz Ukraine / Lviv Mayor Andriy Sadovyi',
  },
  {
    id: 'ev-22',
    date: '2024-05-10',
    formattedDate: '10 May 2024',
    title: 'Russian Northern Border Push',
    location: 'Vovchansk / Lyptsi, Kharkiv Oblast Border',
    lat: 50.2886,
    lng: 36.9386,
    type: 'ground_operation',
    description: 'Russian motorized elements crossed the international border north of Kharkiv to establish a buffer zone, sparking intense house-to-house combat in Vovchansk.',
    strategicSignificance: 'Forced Ukraine to redeploy elite reserve brigades from the eastern Pokrovsk axis to stabilize the northern border.',
    weaponsUsed: 'Glided FAB-1500 bombs, drone-corrected artillery',
    verifiedSource: 'Kharkiv Operational Tactical Command',
  },
  {
    id: 'ev-23',
    date: '2024-07-08',
    formattedDate: '08 Jul 2024',
    title: 'Okhmatdyt Children’s Hospital Hit',
    location: 'Shevchenkivskyi District, Kyiv',
    lat: 50.4501,
    lng: 30.4850,
    type: 'russian_strike',
    description: 'A Russian Kh-101 low-flying cruise missile impacted the toxicology wing of Ukraine’s largest children’s hospital during daytime clinic hours.',
    strategicSignificance: 'Condemned at an emergency UN Security Council session; catalyzed NATO agreements on accelerated F-16 and Patriot deployments.',
    weaponsUsed: 'Kh-101 low-observable cruise missile with turbojet engine intact',
    verifiedSource: 'UN Human Rights Monitoring Mission in Ukraine',
  },
  {
    id: 'ev-24',
    date: '2024-08-06',
    formattedDate: '06 Aug 2024',
    title: 'Surprise Kursk Incursion (Russia)',
    location: 'Sudzha / Korenevo, Kursk Oblast, Russia',
    lat: 51.1925,
    lng: 35.2711,
    type: 'ukrainian_strike',
    description: 'Ukrainian mechanized brigades executed a surprise offensive into sovereign Russian territory, seizing the Sudzha gas metering hub and over 1,000 square kilometers.',
    strategicSignificance: 'The first foreign military invasion of sovereign Russian territory since WWII, creating a strategic leverage chip and exposing border defense gaps.',
    weaponsUsed: 'Marder 1A3 IFV, Stryker, HIMARS, EW mobile denial clusters',
    verifiedSource: 'General Staff of AFU / Russian Ministry of Defence',
  },
  {
    id: 'ev-25',
    date: '2024-09-03',
    formattedDate: '03 Sep 2024',
    title: 'Poltava Military Institute Strike',
    location: 'Poltava City, Central Ukraine',
    lat: 49.5883,
    lng: 34.5514,
    type: 'russian_strike',
    description: 'Two Iskander-M ballistic missiles struck the main building and dining hall of the Poltava Military Institute of Communications, killing over 50 cadets and personnel.',
    strategicSignificance: 'One of the single deadliest ballistic missile strikes of 2024 due to short flight-time (under 3 minutes from launch in Russia).',
    weaponsUsed: '9M723 Iskander-M quasi-ballistic missiles with cluster/HE warheads',
    verifiedSource: 'Ministry of Internal Affairs of Ukraine',
  },
  {
    id: 'ev-26',
    date: '2024-10-02',
    formattedDate: '02 Oct 2024',
    title: 'Fall of Vuhledar Fortress City',
    location: 'Vuhledar, Southern Donetsk Sector',
    lat: 47.7806,
    lng: 37.2486,
    type: 'ground_operation',
    description: 'Ukrainian 72nd Mechanized Brigade withdrew from the elevated coal-mining city of Vuhledar after Russian forces executed pincers threatening full encirclement.',
    strategicSignificance: 'Ended a two-year siege where Russia lost hundreds of armored vehicles; secured the southern railway line to Crimea from Ukrainian artillery range.',
    weaponsUsed: 'Heavy glide bombs, flanking motorized columns',
    verifiedSource: 'Khortytsia Operational Strategic Group',
  },
  {
    id: 'ev-27',
    date: '2024-11-21',
    formattedDate: '21 Nov 2024',
    title: 'Oreshnik Hypersonic Missile on Dnipro',
    location: 'Dnipro City (Yuzhmash Aerospace Complex)',
    lat: 48.4350,
    lng: 35.0080,
    type: 'russian_strike',
    description: 'Russia launched its newly unveiled "Oreshnik" intermediate-range hypersonic ballistic missile featuring multiple independently targetable non-nuclear submunitions at Dnipro.',
    strategicSignificance: 'A dramatic escalatory demonstration designed as a response to Western authorization of ATACMS and Storm Shadow strikes deep into Russian territory.',
    weaponsUsed: 'Oreshnik experimental IRBM with MIRV re-entry bodies',
    verifiedSource: 'Presidential Address Moscow / Pentagon Official Briefing',
  },
  {
    id: 'ev-28',
    date: '2025-04-13',
    formattedDate: '13 Apr 2025',
    title: 'Intense Sumy Border Zone Bombardment',
    location: 'Sumy City & Northern Border Outposts',
    lat: 50.9077,
    lng: 34.7981,
    type: 'russian_strike',
    description: 'Russian aerospace forces launched massive glide-bomb salvos targeting border logistics routes and Ukrainian defensive nodes opposite Kursk.',
    strategicSignificance: 'Demonstrated continued reliance on high-tonnage aerial stand-off munitions to degrade cross-border logistical lines.',
    weaponsUsed: 'FAB-3000 UMPK superheavy glide bombs',
    verifiedSource: 'Sumy Regional Military Administration',
  },
  {
    id: 'ev-29',
    date: '2025-08-20',
    formattedDate: '20 Aug 2025',
    title: 'Long-Range Drone Strikes on Russian Refineries',
    location: 'Rostov / Volgograd / Samara, Russia',
    lat: 47.2357,
    lng: 39.7015,
    type: 'ukrainian_strike',
    description: 'Coordinated Ukrainian deep-strike unmanned aircraft hit distillation towers and primary refining columns at multiple major oil complexes across southern Russia.',
    strategicSignificance: 'Temporarily curtailed Russian domestic gasoline refining capacity by 12% and disrupted military logistics fuel depots.',
    weaponsUsed: 'Lyutyi long-range strike drones, Bober drones',
    verifiedSource: 'HUR Military Intelligence Service',
  },
  {
    id: 'ev-30',
    date: '2025-11-05',
    formattedDate: '05 Nov 2025',
    title: 'Defense of Pokrovsk Transit Hub',
    location: 'Pokrovsk / Myrnohrad, Donetsk Oblast',
    lat: 48.2828,
    lng: 37.1764,
    type: 'ground_operation',
    description: 'Ukrainian defense forces fortified key railway spurs and slag heaps west of Selydove, grinding down Russian mechanized thrusts aimed at the Pokrovsk logistical gateway.',
    strategicSignificance: 'Maintained Ukraine’s primary supply route linking Kramatorsk/Sloviansk to central Dnipropetrovsk Oblast.',
    weaponsUsed: 'FPV kamikaze drone swarms, Bradley 25mm chain guns, cluster artillery',
    verifiedSource: 'ISW Conflict Assessment',
  },
  {
    id: 'ev-31',
    date: '2026-05-18',
    formattedDate: '18 May 2026',
    title: 'Black Sea Autonomous Drone Campaign',
    location: 'Novorossiysk Harbor, Eastern Black Sea',
    lat: 44.7154,
    lng: 37.7686,
    type: 'ukrainian_strike',
    description: 'Ukrainian Magura V5 maritime autonomous surface vessels equipped with air-defense missiles penetrated harbor defenses, striking two Russian patrol corvettes.',
    strategicSignificance: 'Sustained Ukraine’s total sea denial of the Black Sea without possessing a conventional surface navy.',
    weaponsUsed: 'Magura V5 & Sea Baby naval drone wolfpacks with R-73 heatseeking missiles',
    verifiedSource: 'SBU Naval Operations Directorate',
  },
  {
    id: 'ev-32',
    date: '2026-11-12',
    formattedDate: '12 Nov 2026',
    title: 'Trilateral Diplomatic Talks in Abu Dhabi',
    location: 'Abu Dhabi / International Diplomatic Channel',
    lat: 48.4647,
    lng: 35.0407,
    type: 'disputed_other',
    description: 'Diplomatic delegations held quiet trilateral consultations regarding civilian energy infrastructure security and prisoner exchanges, while frontline positional combat endured.',
    strategicSignificance: 'Represented ongoing multilateral diplomatic pressure to stabilize the frontlines as both nations brace for winter campaign.',
    weaponsUsed: 'Diplomatic negotiations, IAEA monitoring, back-channel mediation',
    verifiedSource: 'International Wire Dispatches / Reuters',
  },
  {
    id: 'ev-33',
    date: '2026-11-23',
    formattedDate: '23 Nov 2026',
    title: 'Current Frontline Standoff & Attrition',
    location: 'Donbas / Kursk Buffer / Zaporizhzhia',
    lat: 48.1368,
    lng: 37.7497,
    type: 'ground_operation',
    description: 'High-intensity attritional combat across a 1,200 km active contact line. Positional fighting concentrated around Kupiansk, Chasiv Yar, Kurakhove, and the Kursk buffer zone.',
    strategicSignificance: 'Demonstrates modern drone-dominated warfare with total aerial surveillance, heavy reliance on FPV strike drones, and fortified trench lines.',
    weaponsUsed: 'Thermal-optic FPV strike drones, fiber-optic guided munitions, glide bombs',
    verifiedSource: 'KJCPL Ground Bureau / ISW Live Telemetry',
  },
];

// Territorial control keyframes representing Russian occupation polygons over time
// Simplified SVG polygon paths (viewBox: 0 0 900 560)
export const TERRITORY_KEYFRAMES: TerritoryKeyframe[] = [
  {
    date: '2022-02-24',
    occupiedPercentage: 7.1,
    description: 'Pre-invasion status: Crimea and parts of Donbas occupied since 2014.',
    // Pre-2022 baseline: Crimea + parts of ORDLO (Donetsk & Luhansk)
    polygonPath: 'M 590,460 L 635,460 L 685,505 L 675,540 L 620,535 L 590,490 Z M 760,285 L 810,290 L 835,340 L 780,360 L 755,315 Z',
  },
  {
    date: '2022-03-25',
    occupiedPercentage: 24.8,
    description: 'Maximum Russian territorial expansion across North (Kyiv, Chernihiv, Sumy), East, and South.',
    // North Kyiv axis + Sumy + Kharkiv border + Donbas + South (Kherson, Zaporizhzhia south, Mariupol)
    polygonPath: 'M 410,70 L 490,75 L 520,130 L 450,150 L 390,140 L 375,100 Z M 530,100 L 660,110 L 680,180 L 610,195 L 540,150 Z M 590,460 L 635,460 L 685,505 L 675,540 L 620,535 L 590,490 Z M 550,380 L 650,360 L 750,380 L 820,340 L 840,290 L 720,250 L 680,300 L 580,340 Z',
  },
  {
    date: '2022-04-10',
    occupiedPercentage: 19.3,
    description: 'Russian retreat from northern Ukraine (Kyiv, Chernihiv, Sumy liberated). Focus shifts entirely to Donbas and South.',
    // North cleared. Remaining: South Kherson, Melitopol, Mariupol, Donbas, Izyum
    polygonPath: 'M 590,460 L 635,460 L 685,505 L 675,540 L 620,535 L 590,490 Z M 560,390 L 620,375 L 720,365 L 800,345 L 835,300 L 780,240 L 710,260 L 680,320 L 590,360 Z',
  },
  {
    date: '2022-07-15',
    occupiedPercentage: 19.8,
    description: 'Capture of Severodonetsk and Lysychansk; Russia consolidates Luhansk Oblast.',
    polygonPath: 'M 590,460 L 635,460 L 685,505 L 675,540 L 620,535 L 590,490 Z M 560,390 L 620,375 L 720,365 L 800,345 L 840,280 L 790,230 L 710,255 L 680,320 L 580,365 Z',
  },
  {
    date: '2022-11-15',
    occupiedPercentage: 17.1,
    description: 'Ukrainian counteroffensives liberate Kharkiv Oblast (Izyum, Kupyansk) and Kherson city (west bank of Dnipro).',
    // Kherson city liberated. Russian line behind Dnipro River. Kharkiv cleaned.
    polygonPath: 'M 590,460 L 635,460 L 685,505 L 675,540 L 620,535 L 590,490 Z M 605,395 L 650,380 L 720,370 L 800,345 L 835,285 L 785,255 L 745,280 L 710,335 L 630,375 Z',
  },
  {
    date: '2023-06-01',
    occupiedPercentage: 17.5,
    description: 'Fall of Bakhmut after 10-month battle. Frontlines largely static trench network.',
    polygonPath: 'M 590,460 L 635,460 L 685,505 L 675,540 L 620,535 L 590,490 Z M 605,395 L 650,380 L 720,370 L 800,345 L 835,285 L 775,250 L 740,285 L 710,335 L 630,375 Z',
  },
  {
    date: '2024-03-01',
    occupiedPercentage: 17.8,
    description: 'Fall of Avdiivka stronghold. Russian advances toward Ocheretyne and Pokrovsk axis.',
    polygonPath: 'M 590,460 L 635,460 L 685,505 L 675,540 L 620,535 L 590,490 Z M 605,395 L 650,380 L 720,370 L 800,345 L 835,285 L 770,250 L 735,285 L 710,335 L 630,375 Z',
  },
  {
    date: '2024-09-01',
    occupiedPercentage: 18.1,
    description: 'Ukrainian surprise Kursk incursion inside Russian border territory; Russian gradual advances in Donbas (Pokrovsk, Vuhledar).',
    // Donbas + South + Kursk incursion pocket (blue indicator, Russian held in red)
    polygonPath: 'M 590,460 L 635,460 L 685,505 L 675,540 L 620,535 L 590,490 Z M 605,395 L 650,380 L 720,370 L 800,345 L 835,285 L 765,245 L 730,285 L 705,335 L 630,375 Z',
  },
  {
    date: '2026-11-23',
    occupiedPercentage: 18.2,
    description: 'Current frontlines (Nov 2026): Stabilized contact line across Donbas, Zaporizhzhia, and contested Kursk buffer zone.',
    polygonPath: 'M 590,460 L 635,460 L 685,505 L 675,540 L 620,535 L 590,490 Z M 605,395 L 650,380 L 720,370 L 800,345 L 835,285 L 760,240 L 725,285 L 700,335 L 630,375 Z',
  },
];

// Helper to find interpolated or nearest territory keyframe based on a date string
export function getTerritoryForDate(currentDateStr: string): TerritoryKeyframe {
  const targetTime = new Date(currentDateStr).getTime();
  let matched = TERRITORY_KEYFRAMES[0];

  for (const kf of TERRITORY_KEYFRAMES) {
    if (new Date(kf.date).getTime() <= targetTime) {
      matched = kf;
    } else {
      break;
    }
  }

  return matched;
}

// Major Milestones for one-click quick jump
export const TIMELINE_MILESTONES = [
  { label: 'Feb 2022 Invasion', date: '2022-02-24' },
  { label: 'Apr 2022 Kyiv Saved', date: '2022-04-02' },
  { label: 'Sep 2022 Kharkiv Blitz', date: '2022-09-10' },
  { label: 'Nov 2022 Kherson Free', date: '2022-11-11' },
  { label: 'May 2023 Bakhmut', date: '2023-05-21' },
  { label: 'Feb 2024 Avdiivka', date: '2024-02-17' },
  { label: 'Aug 2024 Kursk Incursion', date: '2024-08-06' },
  { label: 'Nov 2024 Oreshnik Strike', date: '2024-11-21' },
  { label: 'Nov 2026 Current Front', date: '2026-11-23' },
];
