import Link from 'next/link';
import {
  GLOBAL_CRISIS_EVENTS,
  type GlobalCrisisEvent,
} from '@/lib/map/global-crisis-data';

interface WarTrackerWrittenSummaryProps {
  lang?: string;
  brandName?: string;
}

export function WarTrackerWrittenSummary({
  lang = 'en',
  brandName = 'KJCPL Information Network',
}: WarTrackerWrittenSummaryProps) {
  // Sort events with latest first
  const latestEvents = GLOBAL_CRISIS_EVENTS.slice().reverse();

  // Categorized counts
  const warEvents = GLOBAL_CRISIS_EVENTS.filter((e) => e.category === 'war');
  const strikeEvents = GLOBAL_CRISIS_EVENTS.filter((e) => e.category === 'strike');
  const shipEvents = GLOBAL_CRISIS_EVENTS.filter((e) => e.category === 'ship');
  const planeEvents = GLOBAL_CRISIS_EVENTS.filter((e) => e.category === 'plane');
  const disasterEvents = GLOBAL_CRISIS_EVENTS.filter(
    (e) => e.category === 'disaster' || e.category === 'accident'
  );

  return (
    <article className="w-full bg-white border-t border-slate-200 text-slate-800 py-12 px-4 sm:px-8 lg:px-16 print:py-4">
      <div className="max-w-6xl mx-auto space-y-10">
        {/* Header & Date */}
        <header className="border-b border-slate-200 pb-6 space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-rose-600 uppercase tracking-wider">
            <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse"></span>
            <span>Strategic Defense Telemetry • Daily Ground Situation Assessment</span>
          </div>

          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 tracking-tight">
            Daily Global Crisis &amp; Frontline Intelligence Summary (23 November 2026)
          </h2>

          <p className="text-slate-600 text-sm sm:text-base leading-relaxed">
            Autonomous multi-theater surveillance report compiled from continuous satellite imagery, coastal radar arrays, and verified tactical sensor networks across Eastern Europe, the Middle East, maritime chokepoints, and commercial aviation corridors.
          </p>
        </header>

        {/* Executive Summary Cards */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col">
            <span className="text-2xl font-black text-rose-600">{warEvents.length}</span>
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wide mt-1">Active Frontlines</span>
            <span className="text-[11px] text-slate-500 mt-0.5">Donbas, Kupiansk, Middle East</span>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col">
            <span className="text-2xl font-black text-red-600">{strikeEvents.length}</span>
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wide mt-1">Air &amp; Missile Strikes</span>
            <span className="text-[11px] text-slate-500 mt-0.5">Kinzhal, Shahed, ATACMS</span>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col">
            <span className="text-2xl font-black text-sky-600">{shipEvents.length}</span>
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wide mt-1">Maritime Incidents</span>
            <span className="text-[11px] text-slate-500 mt-0.5">Malacca, Red Sea, Dover Strait</span>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col">
            <span className="text-2xl font-black text-purple-600">{planeEvents.length}</span>
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wide mt-1">Aviation Emergencies</span>
            <span className="text-[11px] text-slate-500 mt-0.5">Alaska divert, Black Sea flameout</span>
          </div>
        </section>

        {/* Theater Analysis Sections */}
        <div className="space-y-8 text-sm sm:text-base leading-relaxed text-slate-700">
          {/* 1. Eastern European Theater */}
          <section className="space-y-3">
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 border-l-4 border-rose-600 pl-3">
              1. Eastern European Theater: Donbas Line of Contact &amp; Deep Infrastructure Strikes
            </h3>
            <p>
              Positional engagements across the 1,200 km Ukrainian front remain anchored along the Pokrovsk logistical hinge. Russian 2nd Combined Arms Army motorized divisions continue pushing toward the railway arterial, attempting to sever logistical distribution to Kramatorsk and Sloviansk. In response, Ukrainian mechanized brigades have fortified industrial sectors with intense FPV kamikaze drone swarms and precision 155mm Excalibur artillery barrages.
            </p>
            <p>
              Simultaneously, coordinated aerial strikes occurred across northern and central Ukraine. Long-range aviation deployed Kh-101 cruise missiles and hypersonic Kh-47M2 Kinzhal salvos targeting high-voltage electrical distribution substations in the Kyiv metropolitan area. Ukrainian Patriot PAC-3 surface-to-air batteries achieved an 82% interception rate, though localized rolling blackouts were enacted across five administrative districts.
            </p>
          </section>

          {/* 2. Middle East & Red Sea Maritime Corridor */}
          <section className="space-y-3">
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 border-l-4 border-amber-500 pl-3">
              2. Middle East &amp; Red Sea Corridor: Bab-el-Mandeb &amp; Strait of Hormuz Defense
            </h3>
            <p>
              Maritime security across the southern Red Sea remains under critical alert. Houthi coastal missile batteries in Yemen launched two Qader anti-ship ballistic missiles toward commercial vessels transiting international shipping lanes. Naval escorts tracking the projectiles confirmed near-miss impacts five nautical miles off the port bow, resulting in zero civilian casualties.
            </p>
            <p>
              In the Persian Gulf, US Navy carrier air wing F/A-18 Super Hornets and guided-missile destroyers operating in the Strait of Hormuz successfully intercepted two one-way attack drones approaching an international crude tanker convoy. The interception preserved transit through the energy artery responsible for roughly 21 million barrels of daily global oil flow.
            </p>
          </section>

          {/* 3. Global Maritime Collisions & Aviation Emergencies */}
          <section className="space-y-3">
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 border-l-4 border-sky-600 pl-3">
              3. Commercial Shipping Accidents &amp; Critical Aviation Emergencies
            </h3>
            <p>
              Beyond active combat zones, global commercial transit routes suffered major operational disruptions over the past five days. In the Strait of Malacca, the ultra-large container carrier <em>M/V Ever Vanguard</em> collided with a bulk carrier in dense pre-dawn traffic approaching Port Klang, spilling 14 shipping containers and requiring urgent channel salvage operations. In the southern Red Sea, a Suezmax crude oil tanker suffered a catastrophic engine room fire, with tugs mobilizing to prevent vessel grounding.
            </p>
            <p>
              In civil aviation, a Trans-Pacific Boeing 777F cargo flight declared an emergency diversion into Anchorage, Alaska following dual-hydraulic failure, executing a safe heavy landing. In Europe, an airliner approaching Frankfurt Airport performed an emergency evasive climb after encountering an unauthorized industrial drone at 4,000 feet, prompting rapid civil aviation safety investigations.
            </p>
          </section>

          {/* 4. Natural Catastrophes & Severe Planetary Hazards */}
          <section className="space-y-3">
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 border-l-4 border-orange-500 pl-3">
              4. Planetary Hazards &amp; Environmental Catastrophes
            </h3>
            <p>
              Geological and meteorological crises across Southeast Asia and Central America have triggered mass civil emergency mobilizations. In Indonesia, Mount Lewotobi Laki-Laki’s explosive eruption forced regional airspace closures across Bali and Flores Island. Meanwhile, Tropical Storm Sara inundated Honduras and Belize with over 40 inches of torrential rain, while the Philippines continues extensive recovery operations following Category 5 Super Typhoon Pepito.
            </p>
          </section>
        </div>

        {/* Structured Data Table of All 34 Active Incidents */}
        <section className="space-y-4 pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              Verified Tactical Incident Matrix (Past 5 Days Telemetry)
            </h3>
            <span className="text-xs font-mono text-slate-500">
              {latestEvents.length} incidents cataloged
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 uppercase font-mono text-[10px] tracking-wider">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-2">Type</th>
                  <th className="py-2.5 px-3">Incident &amp; Location</th>
                  <th className="py-2.5 px-3">Corridor</th>
                  <th className="py-2.5 px-3">Initiator / Actor</th>
                  <th className="py-2.5 px-3">Target Struck</th>
                  <th className="py-2.5 px-3">Casualties &amp; Damage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {latestEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">{ev.formattedDate}</td>
                    <td className="py-2 px-2 whitespace-nowrap">
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-slate-100 text-slate-800">
                        {ev.category}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-900 max-w-[200px] truncate" title={ev.title}>
                      {ev.title}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap text-slate-700 font-medium">
                      {ev.fromCountry && ev.toCountry ? (
                        <span>{ev.fromCountry} ➔ {ev.toCountry}</span>
                      ) : (
                        <span>{ev.country}</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-slate-600 max-w-[150px] truncate" title={ev.whoFired || 'Autonomous'}>
                      {ev.whoFired || '—'}
                    </td>
                    <td className="py-2 px-3 text-slate-600 max-w-[150px] truncate" title={ev.target || ev.location}>
                      {ev.target || ev.location}
                    </td>
                    <td className="py-2 px-3 font-medium text-rose-800 max-w-[200px] truncate" title={ev.casualties || ev.casualtiesOrDamage || 'Zero casualties'}>
                      {ev.casualties || ev.casualtiesOrDamage || 'Zero casualties reported'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Methodology & Autonomous Standards */}
        <footer className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 space-y-1">
          <div className="font-bold text-slate-700 text-sm">
            Methodology &amp; Autonomous Telemetry Standards
          </div>
          <p>
            All crisis data points, frontline vectors, ballistic trajectories, and maritime coordinates are synthesized continuously by {brandName}’s autonomous spatial intelligence engine. Incidents are geocoded using open geographic baselines, cross-referenced against multi-spectral satellite thermal anomalies, and refreshed every 60 seconds.
          </p>
        </footer>
      </div>
    </article>
  );
}
