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
  const pageTitle = `Terms of Service & Disclaimer • ${brandName}`;

  return {
    metadataBase: new URL(SITE_URL),
    title: pageTitle,
    description: `Terms of Service, intellectual property rights, syndication policies, and disclaimers for ${brandFullName}.`,
    alternates: {
      canonical: `${SITE_URL}/en/terms`,
      languages: {
        en: `${SITE_URL}/en/terms`,
        'x-default': `${SITE_URL}/en/terms`,
      },
    },
    openGraph: {
      title: pageTitle,
      description: `Terms of Service, intellectual property rights, and disclaimers for ${brandFullName}.`,
      url: `${SITE_URL}/en/terms`,
      siteName: `${brandFullName} (${brandName})`,
      type: 'website',
    },
  };
}

export default async function TermsPage({ params }: PageProps) {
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
                Terms of Use & Disclaimer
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

      {/* Main Content */}
      <main className="flex-1 py-12 sm:py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-12 pb-8 border-b border-slate-800">
            <span className="px-3.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/20 inline-block mb-4">
              Legal Agreement
            </span>
            <h1 className="text-3xl sm:text-5xl font-serif font-black text-white tracking-tight mb-4">
              Terms of Service & Disclaimer
            </h1>
            <p className="text-sm text-slate-400 font-mono">
              Rules and terms governing reader access, intellectual property, and content syndication on {brandFullName}.
            </p>
          </div>

          <div className="space-y-10 text-slate-300 text-sm sm:text-base leading-relaxed">
            {/* 1. Acceptance */}
            <section className="bg-slate-900/40 p-8 rounded-2xl border border-slate-800">
              <h2 className="text-2xl font-serif font-bold text-white mb-4">1. Agreement to Terms</h2>
              <p>
                By accessing, reading, or syndicating content from <strong>{brandFullName}</strong> (<code>kjcpl.site</code>), you agree to be bound by these Terms of Service, all applicable laws and regulations, and agree that you are responsible for compliance with local legal requirements. If you do not agree with any of these terms, you are prohibited from using this site.
              </p>
            </section>

            {/* 2. Intellectual Property */}
            <section className="bg-slate-900/40 p-8 rounded-2xl border border-slate-800">
              <h2 className="text-2xl font-serif font-bold text-white mb-4">2. Intellectual Property & Syndication Rights</h2>
              <p className="mb-4">
                All original news stories, investigative dossiers, graphics, photographs, and video clips published by {brandName} are protected by applicable copyright and trademark laws.
              </p>
              <ul className="list-disc pl-5 space-y-2 text-xs sm:text-sm">
                <li><strong>Personal Reading:</strong> You are granted a limited license for personal, non-commercial viewing.</li>
                <li><strong>Fair Use & Quotation:</strong> Brief excerpts (up to 60 words) may be quoted with a direct, clickable hyperlink back to the original article on <code>kjcpl.site</code>.</li>
                <li><strong>Prohibition on Automated Scraping:</strong> Systematic scraping, wholesale reproduction, framing, or harvesting of articles via automated bots or AI scrapers without written syndication agreements is strictly prohibited.</li>
              </ul>
            </section>

            {/* 3. Disclaimer */}
            <section className="bg-slate-900/40 p-8 rounded-2xl border border-slate-800">
              <h2 className="text-2xl font-serif font-bold text-white mb-4">3. News & Telemetry Disclaimer</h2>
              <p className="mb-4">
                While {brandName} makes every journalistic effort to ensure the accuracy and timeliness of road transit status (NH-44/Sinthan Top), weather advisories, and administrative circulars:
              </p>
              <ul className="list-disc pl-5 space-y-2 text-xs sm:text-sm">
                <li>Materials on this website are provided on an &ldquo;as is&rdquo; basis for informational and civic awareness purposes.</li>
                <li>Weather conditions in Himalayan mountain passes can change rapidly. Drivers and travelers are advised to verify real-time status with local Traffic Police control rooms before embarking on high-altitude transit.</li>
                <li>Legal, financial, and medical articles are journalistic reports and do not constitute professional legal, investment, or medical advice.</li>
              </ul>
            </section>

            {/* 4. External Links */}
            <section className="bg-slate-900/40 p-8 rounded-2xl border border-slate-800">
              <h2 className="text-2xl font-serif font-bold text-white mb-4">4. Third-Party Websites & Services</h2>
              <p>
                Our articles frequently link to official government portals, court archives, and authoritative external sources. {brandName} is not responsible for the contents or privacy practices of external third-party sites linked from our portal.
              </p>
            </section>

            {/* 5. Jurisdiction */}
            <section className="bg-slate-900/40 p-8 rounded-2xl border border-slate-800">
              <h2 className="text-2xl font-serif font-bold text-white mb-4">5. Governing Law & Jurisdiction</h2>
              <p>
                Any claims, legal actions, or disputes relating to <code>kjcpl.site</code> or {brandFullName} shall be governed by the laws of India, subject to the exclusive jurisdiction of the competent courts in the Union Territory of Jammu & Kashmir and Ladakh.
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
