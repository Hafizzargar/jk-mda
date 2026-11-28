export const dynamic = 'force-static';

import { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { createServerAnonClient } from '@/lib/supabase-server';
import { SITE_URL, SITE_NAME, SITE_SHORT_NAME } from '@/lib/config';
import { getBrandSettings } from '@/lib/brand';
import { getFooterContactSettings } from '@/lib/contact';
import { getTemplateTheme, type TemplateId } from '@/lib/templates';
import { SiteFooter } from '@/components/navigation/SiteFooter';

export const revalidate = 300;

interface PageProps {
  params: Promise<{ lang: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  const supabase = createServerAnonClient();
  const brand = await getBrandSettings(supabase);
  const brandName = brand.name || SITE_SHORT_NAME;
  const brandFullName = brand.full_name || SITE_NAME;
  const pageTitle = `About Us • ${brandName} Newsroom`;

  return {
    metadataBase: new URL(SITE_URL),
    title: pageTitle,
    description: `Discover the journalistic mission, newsroom standards, and regional correspondents of ${brandFullName} (${brandName}) across Jammu, Kashmir, Chenab Valley, and Ladakh.`,
    alternates: {
      canonical: `${SITE_URL}/en/about`,
      languages: {
        en: `${SITE_URL}/en/about`,
        'x-default': `${SITE_URL}/en/about`,
      },
    },
    openGraph: {
      title: pageTitle,
      description: `Discover the journalistic mission, newsroom standards, and regional correspondents of ${brandFullName}.`,
      url: `${SITE_URL}/en/about`,
      siteName: `${brandFullName} (${brandName})`,
      type: 'website',
    },
  };
}

export default async function AboutUsPage({ params }: PageProps) {
  const { lang } = await params;
  const langPrefix = '/en';

  const supabase = createServerAnonClient();
  const [brand, footerContact, activeTemplateRow] = await Promise.all([
    getBrandSettings(supabase),
    getFooterContactSettings(supabase),
    supabase.from('site_settings').select('value').eq('key', 'active_template').maybeSingle(),
  ]);

  const dbTemplateId = (activeTemplateRow.data?.value as { template_id?: string } | null)?.template_id as TemplateId | undefined;
  const theme = getTemplateTheme(dbTemplateId || 'classic-editorial');

  const brandName = brand.name || SITE_SHORT_NAME;
  const brandFullName = brand.full_name || SITE_NAME;

  return (
    <div className="min-h-screen bg-[#0B0F19] text-slate-100 flex flex-col font-sans">
      {/* Header */}
      <header className="sticky top-0 z-40 w-full border-b border-slate-800/80 bg-[#0B0F19]/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between">
          <Link href={langPrefix || '/'} className="flex items-center gap-3 group">
            {brand.logo_url ? (
              <Image
                src={brand.logo_url}
                alt={brandName}
                width={40}
                height={40}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-contain shadow-xs transition-transform group-hover:scale-105"
              />
            ) : (
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-500 text-slate-950 font-serif font-black flex items-center justify-center text-base shadow-xs group-hover:scale-105 transition-transform">
                {brandName[0] || 'K'}
              </div>
            )}
            <div>
              <span className="font-serif font-black text-lg sm:text-xl tracking-tight text-white group-hover:text-amber-400 transition-colors">
                {brandName}
              </span>
              <p className="text-[10px] sm:text-[11px] text-slate-400 font-sans">
                About Our Newsroom
              </p>
            </div>
          </Link>

          <Link
            href={langPrefix || '/'}
            className="flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white bg-slate-900/80 hover:bg-slate-800 border border-slate-700/80 transition group"
          >
            <span className="group-hover:-translate-x-0.5 transition-transform text-amber-400">←</span>
            <span>Back to News</span>
          </Link>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1 py-12 sm:py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <span className="px-3.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/20 inline-block mb-4">
              Editorial Ethos & Regional Record
            </span>
            <h1 className="text-3xl sm:text-5xl font-serif font-black text-white tracking-tight mb-6">
              Journalism of Public Record for Jammu, Kashmir & Ladakh
            </h1>
            <p className="text-base sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
              <strong>{brandFullName}</strong> ({brandName}) is an independent digital news organization dedicated to verified on-ground reporting, civic accountability, and public welfare across North India’s Himalayan frontiers.
            </p>
          </div>

          {/* Pillars */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-16">
            <div className="p-6 rounded-2xl bg-slate-900/40 border border-slate-800/80">
              <div className="text-2xl mb-3">🏔️</div>
              <h3 className="font-bold text-white text-base mb-2">Chenab & Regional Focus</h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Dedicated news desks covering Doda, Kishtwar, Ramban, Bhaderwah, Pir Panjal, and Ladakh that are often bypassed by metropolitan media.
              </p>
            </div>
            <div className="p-6 rounded-2xl bg-slate-900/40 border border-slate-800/80">
              <div className="text-2xl mb-3">📜</div>
              <h3 className="font-bold text-white text-base mb-2">Primary Verification</h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Every administrative order, road closure alert, and court ruling is cross-referenced with primary departmental gazettes and official spokespersons.
              </p>
            </div>
            <div className="p-6 rounded-2xl bg-slate-900/40 border border-slate-800/80">
              <div className="text-2xl mb-3">⚖️</div>
              <h3 className="font-bold text-white text-base mb-2">Civic Accountability</h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Prioritizing public health, drinking water crises, road connectivity, educational reforms, and rural grievances.
              </p>
            </div>
          </div>

          {/* Detailed Narrative */}
          <div className="space-y-10 text-slate-300 text-sm sm:text-base leading-relaxed">
            <section className="bg-slate-900/30 p-8 rounded-2xl border border-slate-800">
              <h2 className="text-2xl font-serif font-bold text-white mb-4">Our Founding Purpose</h2>
              <p className="mb-4">
                Founded to bridge the information gap in the rugged geography of Jammu & Kashmir, <strong>{brandName}</strong> provides fast, verified, and accessible news dispatches to over half a million regional citizens, students, farmers, travelers, and policymakers.
              </p>
              <p>
                From real-time highway transit bulletins on the treacherous <strong>Jammu–Srinagar National Highway (NH-44)</strong> and <strong>Sinthan Top</strong> pass, to municipal grievance reports in Srinagar and agricultural advisories in South Kashmir’s saffron belt, our newsroom acts as a dependable journal of record.
              </p>
            </section>

            <section className="bg-slate-900/30 p-8 rounded-2xl border border-slate-800">
              <h2 className="text-2xl font-serif font-bold text-white mb-4">Newsroom Structure & Bureaus</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm mt-4">
                <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div className="font-bold text-amber-400 mb-1">Central Secretariat & Valley Desk</div>
                  <div className="text-slate-400">Srinagar Bureau • Civil governance, High Court orders, Dal conservation, weather bulletins.</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div className="font-bold text-amber-400 mb-1">Jammu Regional Bureau</div>
                  <div className="text-slate-400">Jammu City • Shivalik plains, commerce, education, infrastructure, transit logistics.</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div className="font-bold text-amber-400 mb-1">Chenab Valley Hub</div>
                  <div className="text-slate-400">Doda & Kishtwar Desk • Hydroelectric projects, highway alerts, healthcare access, mountain farming.</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div className="font-bold text-amber-400 mb-1">Frontier & Trans-Himalayan Desk</div>
                  <div className="text-slate-400">Ladakh & Pir Panjal • Zoji-la connectivity, border development, alpine trade, cultural heritage.</div>
                </div>
              </div>
            </section>

            <section className="bg-slate-900/30 p-8 rounded-2xl border border-slate-800">
              <h2 className="text-2xl font-serif font-bold text-white mb-4">Ownership, Funding & Independence</h2>
              <p className="mb-4">
                <strong>{brandFullName}</strong> is an editorially independent media property. We do not accept political party donations or government media subventions that compromise our journalistic objectivity.
              </p>
              <p>
                Our operations are funded through ethical digital advertising, commercial subscriptions, syndication, and private media investments. Every editorial decision is made strictly on merit, public utility, and adherence to factual truth.
              </p>
            </section>
          </div>
        </div>
      </main>

      {/* Footer */}
      <SiteFooter lang={lang} theme={theme} contactSettings={footerContact} brandSettings={brand} />
    </div>
  );
}
