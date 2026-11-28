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
  const pageTitle = `Contact Us • ${brandName} Newsroom`;

  return {
    metadataBase: new URL(SITE_URL),
    title: pageTitle,
    description: `Official editorial contacts, bureau addresses, news tips, and statutory grievance redressal officer for ${brandFullName}.`,
    alternates: {
      canonical: `${SITE_URL}/en/contact`,
      languages: {
        en: `${SITE_URL}/en/contact`,
        'x-default': `${SITE_URL}/en/contact`,
      },
    },
    openGraph: {
      title: pageTitle,
      description: `Official editorial contacts, bureau addresses, and statutory grievance redressal officer for ${brandFullName}.`,
      url: `${SITE_URL}/en/contact`,
      siteName: `${brandFullName} (${brandName})`,
      type: 'website',
    },
  };
}

export default async function ContactUsPage({ params }: PageProps) {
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
                Contact & Communication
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
          <div className="text-center mb-16">
            <span className="px-3.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/20 inline-block mb-4">
              Get in Touch
            </span>
            <h1 className="text-3xl sm:text-5xl font-serif font-black text-white tracking-tight mb-4">
              Contact KJCPL Newsroom
            </h1>
            <p className="text-sm sm:text-base text-slate-300 max-w-xl mx-auto">
              Reach our regional correspondents, submit verified news tips, or get in touch with our editorial and legal desks.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-12">
            {/* General & Editorial Inquiries */}
            <div className="p-6 rounded-2xl bg-slate-900/40 border border-slate-800 space-y-4">
              <div className="flex items-center gap-3">
                <span className="text-2xl">📬</span>
                <div>
                  <h3 className="font-bold text-white text-base">Editorial News Desk</h3>
                  <p className="text-xs text-slate-400">Press releases, news dispatches, and official statements</p>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800/80">
                <div className="text-xs text-slate-400 mb-1">Central Editorial Email:</div>
                <a
                  href={`mailto:${footerContact.email_editorial || 'contact@kjcpl.site'}`}
                  className="font-mono text-sm text-amber-400 hover:underline break-all"
                >
                  {footerContact.email_editorial || 'contact@kjcpl.site'}
                </a>
              </div>
            </div>

            {/* Whistleblower & News Tips */}
            <div className="p-6 rounded-2xl bg-slate-900/40 border border-slate-800 space-y-4">
              <div className="flex items-center gap-3">
                <span className="text-2xl">🚨</span>
                <div>
                  <h3 className="font-bold text-white text-base">News Tips & Public Leaks</h3>
                  <p className="text-xs text-slate-400">Confidential tips, video evidence, and citizen reports</p>
                </div>
              </div>
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800/80">
                <div className="text-xs text-slate-400 mb-1">Confidential Whistleblower Line:</div>
                <a
                  href={`mailto:${footerContact.email_press || 'tips@kjcpl.site'}`}
                  className="font-mono text-sm text-amber-400 hover:underline break-all"
                >
                  {footerContact.email_press || 'tips@kjcpl.site'}
                </a>
              </div>
            </div>
          </div>

          {/* Statutory Grievance Redressal Officer (Rule 11 IT Rules 2021) */}
          <section className="p-8 rounded-2xl bg-slate-900/60 border border-amber-500/30 mb-12">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-base">
                <span>⚖️</span> Statutory Grievance Redressal Mechanism
              </div>
              <span className="text-[10px] font-mono text-emerald-400 font-bold px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20">
                Rule 11 • IT Rules 2021
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-6">
              In accordance with the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021, readers may register grievances regarding published stories, fact-checking inaccuracies, or ethics violations to our designated Public Grievance Redressal Officer:
            </p>
            <div className="p-5 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2">
              <div className="font-bold text-white text-base">
                {footerContact.grievance_officer_name || 'Adv. Bashir Ahmad'}
              </div>
              <div className="text-xs text-slate-400">Public Grievance Redressal Officer • {brandFullName}</div>
              <div className="text-xs text-slate-400">Jurisdiction: High Court of Jammu & Kashmir and Ladakh</div>
              <div className="pt-2">
                <a
                  href={`mailto:${footerContact.email_grievance || 'grievance@kjcpl.site'}`}
                  className="font-mono text-xs sm:text-sm text-amber-400 hover:underline break-all"
                >
                  Email: {footerContact.email_grievance || 'grievance@kjcpl.site'}
                </a>
              </div>
              <p className="text-[11px] text-slate-500 pt-1">
                * Complaints are acknowledged within 24 hours and addressed within 15 working days as per statutory regulations.
              </p>
            </div>
          </section>

          {/* Bureau Locations */}
          <section className="bg-slate-900/30 p-8 rounded-2xl border border-slate-800">
            <h2 className="text-xl font-serif font-bold text-white mb-6">Regional Bureau Locations</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs sm:text-sm">
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                <div className="font-bold text-amber-400 mb-1">Srinagar Bureau</div>
                <div className="text-slate-400">Press Colony & Dal Gate Hub, Srinagar, J&K (190001)</div>
              </div>
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                <div className="font-bold text-amber-400 mb-1">Jammu Bureau</div>
                <div className="text-slate-400">Tawi Riverfront Press Complex, Jammu, J&K (180001)</div>
              </div>
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                <div className="font-bold text-amber-400 mb-1">Chenab Valley Hub</div>
                <div className="text-slate-400">Pul Doda & District Center, Doda, J&K (182202)</div>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Footer */}
      <SiteFooter lang={lang} theme={theme} contactSettings={footerContact} brandSettings={brand} />
    </div>
  );
}
