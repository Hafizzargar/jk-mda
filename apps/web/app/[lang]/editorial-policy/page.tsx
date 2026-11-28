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
  const pageTitle = `Editorial Standards & Fact-Checking Policy • ${brandName}`;

  return {
    metadataBase: new URL(SITE_URL),
    title: pageTitle,
    description: `Editorial guidelines, fact-checking methodology, verification standards, and corrections policy of ${brandFullName}.`,
    alternates: {
      canonical: `${SITE_URL}/en/editorial-policy`,
      languages: {
        en: `${SITE_URL}/en/editorial-policy`,
        'x-default': `${SITE_URL}/en/editorial-policy`,
      },
    },
    openGraph: {
      title: pageTitle,
      description: `Editorial guidelines, fact-checking methodology, and corrections policy of ${brandFullName}.`,
      url: `${SITE_URL}/en/editorial-policy`,
      siteName: `${brandFullName} (${brandName})`,
      type: 'website',
    },
  };
}

export default async function EditorialPolicyPage({ params }: PageProps) {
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
                Editorial Code of Ethics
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
              Journalistic Standards
            </span>
            <h1 className="text-3xl sm:text-5xl font-serif font-black text-white tracking-tight mb-4">
              Editorial & Fact-Checking Policy
            </h1>
            <p className="text-sm text-slate-400 font-mono">
              The ethical guidelines, accuracy protocols, and correction standards governing {brandFullName}.
            </p>
          </div>

          <div className="space-y-10 text-slate-300 text-sm sm:text-base leading-relaxed">
            {/* 1. Core Commitment */}
            <section className="bg-slate-900/40 p-8 rounded-2xl border border-slate-800">
              <h2 className="text-2xl font-serif font-bold text-white mb-4">1. Commitment to Truth & Verification</h2>
              <p className="mb-4">
                At <strong>{brandFullName}</strong>, accuracy is non-negotiable. We do not publish rumors, unverified social media claims, or sensational clickbait. Every dispatch must be supported by verifiable evidence, primary documents, or first-hand accounts from named public officials and credible witnesses.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6 text-xs sm:text-sm">
                <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800">
                  <div className="font-bold text-amber-400 mb-1">Dual-Source Verification</div>
                  <div className="text-slate-300">Unconfirmed reports require corroboration from at least two independent primary sources before publication.</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800">
                  <div className="font-bold text-amber-400 mb-1">Primary Record Cross-Referencing</div>
                  <div className="text-slate-300">Government gazettes, court orders, FIR filings, and tender documents are cross-checked directly against official registries.</div>
                </div>
              </div>
            </section>

            {/* 2. Transparent Corrections Policy */}
            <section className="bg-slate-900/40 p-8 rounded-2xl border border-slate-800">
              <h2 className="text-2xl font-serif font-bold text-white mb-4">2. Corrections & Clarifications Policy</h2>
              <p className="mb-4">
                Despite rigorous verification, mistakes can occasionally occur. When factual errors are identified, our policy is to correct them swiftly, visibly, and transparently:
              </p>
              <ul className="list-disc pl-5 space-y-2 text-xs sm:text-sm">
                <li>
                  <strong>Correction Footnotes:</strong> Any substantive correction to an article is marked with an explicit <em>Correction Note</em> at the top or bottom of the page, specifying the exact date, time, and nature of the edit.
                </li>
                <li>
                  <strong>Headline Corrections:</strong> If an inaccurate headline was published, it is immediately amended with an editorial clarification.
                </li>
                <li>
                  <strong>Reporting Errors:</strong> Readers who identify factual inaccuracies are encouraged to write directly to our desk at{' '}
                  <a href={`mailto:${footerContact.email_editorial || 'contact@kjcpl.site'}`} className="text-amber-400 underline font-mono">
                    {footerContact.email_editorial || 'contact@kjcpl.site'}
                  </a>{' '}
                  with supporting documentation.
                </li>
              </ul>
            </section>

            {/* 3. Non-Partisanship & Integrity */}
            <section className="bg-slate-900/40 p-8 rounded-2xl border border-slate-800">
              <h2 className="text-2xl font-serif font-bold text-white mb-4">3. Non-Partisanship & Conflict of Interest</h2>
              <p className="mb-4">
                {brandName} maintains strict separation between editorial content and commercial or political interests:
              </p>
              <ul className="list-disc pl-5 space-y-2 text-xs sm:text-sm">
                <li>Journalists and contributors may not hold active party-political offices or accept gifts, hospitality, or remuneration from political organizations.</li>
                <li>Sponsored posts, native advertising, or corporate partnerships are always visibly and unmistakably labeled as <em>Sponsored</em> or <em>Advertisement</em>.</li>
                <li>Editorial bylines and coverage are never traded for advertising spend.</li>
              </ul>
            </section>

            {/* 4. Sourcing & Anonymous Attributions */}
            <section className="bg-slate-900/40 p-8 rounded-2xl border border-slate-800">
              <h2 className="text-2xl font-serif font-bold text-white mb-4">4. Sourcing Standards & Anonymous Sources</h2>
              <p className="mb-3">
                We believe on-the-record sourcing creates the strongest journalism. Anonymous sources are permitted only when:
              </p>
              <ul className="list-disc pl-5 space-y-2 text-xs sm:text-sm">
                <li>The source faces clear threats of physical harm, retaliation, or loss of livelihood for speaking out (e.g. whistleblowers).</li>
                <li>The information is vital to the public interest and cannot be obtained through official channels.</li>
                <li>The source’s reliability and lack of personal motive have been vetted and approved by a senior desk editor.</li>
              </ul>
            </section>

            {/* 5. Responsible Technology & Human Oversight */}
            <section className="bg-slate-900/40 p-8 rounded-2xl border border-slate-800">
              <h2 className="text-2xl font-serif font-bold text-white mb-4">5. Technology & AI Transparency</h2>
              <p>
                In an era of automated content, {brandName} maintains a strict <strong>Human-in-the-Loop</strong> policy. While automated systems assist our newsroom with raw wire surveillance, linguistic translation into Hindi and Urdu, and data structuring, no news report is published without review and approval by human editors. We reject automated mass-content generation in favor of genuine on-ground reporting.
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
