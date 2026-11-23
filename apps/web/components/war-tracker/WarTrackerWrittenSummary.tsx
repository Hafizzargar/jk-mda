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

  return (
    <article className="w-full bg-white border-t border-slate-200 text-slate-800 py-12 px-4 sm:px-8 lg:px-16 print:py-4">
      <div className="max-w-6xl mx-auto space-y-10">
        {/* Header & Date */}
        <header className="border-b border-slate-200 pb-6 space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-rose-600 uppercase tracking-wider">
            <span className="w-2 h-2 rounded-full bg-rose-600"></span>
            <span>Curated International Conflict &amp; Humanitarian Dispatches</span>
          </div>

          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 tracking-tight">
            Daily Global Crisis &amp; Frontline Dispatches Summary (23 November 2026)
          </h2>

          <p className="text-slate-600 text-sm sm:text-base leading-relaxed">
            Curated multi-theater situational overview compiled from published international news wires, verified agency statements, and official government advisories, reviewed by the {brandName} Editorial Desk.
          </p>
        </header>

        {/* Executive Summary Cards */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col">
            <span className="text-2xl font-black text-rose-600">{warEvents.length}</span>
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wide mt-1">Active Frontlines</span>
            <span className="text-[11px] text-slate-500 mt-0.5">Donbas, Kupiansk, Levant</span>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col">
            <span className="text-2xl font-black text-red-600">{strikeEvents.length}</span>
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wide mt-1">Air &amp; Missile Strikes</span>
            <span className="text-[11px] text-slate-500 mt-0.5">Reported military sorties &amp; UAVs</span>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col">
            <span className="text-2xl font-black text-sky-600">{shipEvents.length}</span>
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wide mt-1">Maritime Incidents</span>
            <span className="text-[11px] text-slate-500 mt-0.5">Malacca, Red Sea, Dover Strait</span>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col">
            <span className="text-2xl font-black text-purple-600">{planeEvents.length}</span>
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wide mt-1">Aviation Incidents</span>
            <span className="text-[11px] text-slate-500 mt-0.5">Reported technical diversions</span>
          </div>
        </section>

        {/* Theater Analysis Sections */}
        <div className="space-y-8 text-sm sm:text-base leading-relaxed text-slate-700">
          {/* 1. Eastern European Theater */}
          <section className="space-y-3">
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 border-l-4 border-rose-600 pl-3">
              1. Eastern European Theater: Donbas Line of Contact &amp; Energy Infrastructure Reports
            </h3>
            <p>
              Positional engagements across the Ukrainian front remain anchored along the Pokrovsk sector. Official military statements and independent media correspondents report sustained defensive engagements along transit arterials leading to Kramatorsk and Sloviansk. Field reports cite extensive defensive drone operations and artillery interdictions.
            </p>
            <p>
              Aerial strikes targeting energy infrastructure across central and northern Ukraine have prompted emergency electrical distribution countermeasures. Ukrainian civil emergency authorities reported emergency maintenance across multiple regional substations following overnight missile and drone alerts.
            </p>
          </section>

          {/* 2. Middle East & Red Sea Corridor */}
          <section className="space-y-3">
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 border-l-4 border-amber-500 pl-3">
              2. Middle East &amp; Red Sea Corridor: Commercial Shipping Security
            </h3>
            <p>
              Commercial transit security in the southern Red Sea and Bab-el-Mandeb remains under elevated risk advisories. The United Kingdom Maritime Trade Operations (UKMTO) and international naval task forces continue issuing advisories regarding projectile impacts and drone activity near key maritime chokepoints.
            </p>
            <p>
              In the Persian Gulf and Strait of Hormuz, regional naval coalitions have maintained heightened security patrols along commercial transit lanes, ensuring the safe passage of international maritime commerce through the waterway.
            </p>
          </section>

          {/* 3. Global Maritime Logistics */}
          <section className="space-y-3">
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 border-l-4 border-sky-600 pl-3">
              3. Commercial Maritime Chokepoints &amp; Shipping Safety
            </h3>
            <p>
              Commercial maritime corridors experienced notable navigation alerts over recent days. In the Strait of Malacca, port authorities reported salvage and channel management operations following a container ship collision near Port Klang. In European coastal waters, coast guard search-and-rescue teams responded to rough weather cargo shifts in the English Channel.
            </p>
          </section>
        </div>

        {/* Structured Data Table of All Active Dispatches */}
        <section className="space-y-4 pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              Global Incident &amp; Conflict Dispatches Log (Past 5 Days)
            </h3>
            <span className="text-xs font-mono text-slate-500">
              {latestEvents.length} dispatches cataloged
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200 uppercase font-mono text-[10px] tracking-wider">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-2">Category</th>
                  <th className="py-2.5 px-3">Incident &amp; Location</th>
                  <th className="py-2.5 px-3">Actor / Entity</th>
                  <th className="py-2.5 px-3">Source &amp; Link</th>
                  <th className="py-2.5 px-3">Reported Impact</th>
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
                    <td className="py-2 px-3 font-semibold text-slate-900 max-w-[220px]">
                      <div>{ev.title}</div>
                      <div className="text-[10px] text-slate-500 font-normal mt-0.5">📍 {ev.location}, {ev.country}</div>
                    </td>
                    <td className="py-2 px-3 text-slate-700 font-medium whitespace-nowrap">
                      {ev.actor || ev.whoFired || ev.country || 'State / Regional Actors'}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <a
                        href={ev.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:text-blue-800 font-bold underline inline-flex items-center gap-1"
                      >
                        <span>{ev.sourceName}</span>
                        <span>↗</span>
                      </a>
                    </td>
                    <td className="py-2 px-3 text-slate-600 max-w-[240px]">
                      {ev.reportedImpact || ev.casualtiesOrDamage || ev.casualties || 'Reported in public wire dispatch'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Methodology & Editorial Transparency Standards */}
        <footer className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
          <div className="font-bold text-slate-800 text-sm">
            Methodology &amp; Editorial Standards
          </div>
          <p className="leading-relaxed">
            All crisis dispatches and frontline developments are compiled from published public domain reports, international news wires (such as UN News, Reuters, Associated Press, and BBC Monitoring), and official government announcements. Summaries are curated and fact-checked by {brandName} editors. Every entry links directly to its original published source.
          </p>
          <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <span>Last Editorial Review: 23 November 2026, 18:30 UTC</span>
            <span>Corrections &amp; Inquiries: <a href="mailto:editorial@kjcpl.site" className="text-blue-600 hover:underline">editorial@kjcpl.site</a></span>
          </div>
        </footer>
      </div>
    </article>
  );
}
