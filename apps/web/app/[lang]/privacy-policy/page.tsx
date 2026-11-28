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
  const pageTitle = `Privacy Policy • ${brandName}`;

  return {
    metadataBase: new URL(SITE_URL),
    title: pageTitle,
    description: `Privacy Policy, cookie disclosures, data protection rights, and Google AdSense compliance for ${brandFullName}.`,
    alternates: {
      canonical: `${SITE_URL}/en/privacy-policy`,
      languages: {
        en: `${SITE_URL}/en/privacy-policy`,
        'x-default': `${SITE_URL}/en/privacy-policy`,
      },
    },
    openGraph: {
      title: pageTitle,
      description: `Privacy Policy, cookie disclosures, data protection rights, and Google AdSense compliance for ${brandFullName}.`,
      url: `${SITE_URL}/en/privacy-policy`,
      siteName: `${brandFullName} (${brandName})`,
      type: 'website',
    },
  };
}

export default async function PrivacyPolicyPage({ params }: PageProps) {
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
  const lastUpdated = 'November 26, 2026';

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
                Legal & Privacy Standards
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
      <main className="flex-1 py-10 sm:py-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Document Header */}
          <div className="mb-10 pb-8 border-b border-slate-800">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 mb-4">
              <span>●</span> Google Publisher & Privacy Compliant
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-serif font-bold text-white tracking-tight mb-4">
              Privacy Policy
            </h1>
            <p className="text-sm text-slate-400 font-mono">
              Effective Date: {lastUpdated} • Publisher: {brandFullName} ({brandName})
            </p>
          </div>

          {/* Legal Body */}
          <div className="prose prose-invert max-w-none space-y-8 text-slate-300 text-sm sm:text-base leading-relaxed">
            <section className="bg-slate-900/40 p-6 rounded-2xl border border-slate-800/80">
              <h2 className="text-xl font-bold text-white mb-3">1. Overview & Commitment</h2>
              <p>
                At <strong>{brandFullName}</strong> (accessible via <code>https://www.kjcpl.site</code>), safeguarding the privacy of our readers is among our core institutional priorities. This Privacy Policy outlines the types of information recorded and collected by our news portal and how we handle and protect that information.
              </p>
              <p className="mt-3 text-xs text-slate-400">
                If you have questions or require further information regarding our data privacy procedures, please contact our Editorial Privacy Desk at{' '}
                <a href={`mailto:${footerContact.email_editorial || 'contact@kjcpl.site'}`} className="text-amber-400 underline">
                  {footerContact.email_editorial || 'contact@kjcpl.site'}
                </a>.
              </p>
            </section>

            <section className="bg-slate-900/40 p-6 rounded-2xl border border-slate-800/80">
              <h2 className="text-xl font-bold text-white mb-3">2. Log Files</h2>
              <p>
                {brandName} adheres to standard operational procedures of using log files. These files log visitors when they access website articles. The data gathered includes:
              </p>
              <ul className="list-disc pl-5 mt-2 space-y-1 text-slate-300 text-xs sm:text-sm">
                <li>Internet Protocol (IP) addresses (processed with privacy safeguards)</li>
                <li>Browser specification, browser version, and platform environment</li>
                <li>Internet Service Provider (ISP) network signatures</li>
                <li>Date and time stamps of article access</li>
                <li>Referring and exit pages</li>
                <li>Aggregated diagnostic statistics to assess server load and telemetry performance</li>
              </ul>
              <p className="mt-3 text-xs text-slate-400">
                Log file data is not linked to any personally identifiable information and is utilized exclusively for site administration, detecting network security threats, and optimizing news dispatch delivery.
              </p>
            </section>

            <section className="bg-slate-900/40 p-6 rounded-2xl border border-amber-500/30">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-base mb-2">
                <span>🛡️</span> Mandatory Advertising Partner Disclosures
              </div>
              <h2 className="text-xl font-bold text-white mb-3">3. Google AdSense & DoubleClick DART Cookies</h2>
              <p>
                Google is a third-party vendor on our news website. Google utilizes cookies, specifically known as <strong>DART cookies</strong>, to serve advertisements to visitors of <code>kjcpl.site</code> based on their visit to this website and other websites across the Internet.
              </p>
              <ul className="list-disc pl-5 mt-3 space-y-2 text-xs sm:text-sm text-slate-300">
                <li>
                  Third-party ad networks or vendors (including Google AdSense) may automatically receive your IP address when ad banners or units are rendered in your browser.
                </li>
                <li>
                  Other tracking technologies (such as cookies, JavaScript, or Web Beacons) may also be used by third-party ad networks to gauge advertising campaign efficacy or personalize promotional content.
                </li>
                <li>
                  <strong>Opt-Out Mechanism:</strong> Readers may choose to decline the use of DART cookies by visiting the Google Ad and Content Network Privacy Policy at{' '}
                  <a
                    href="https://policies.google.com/technologies/ads"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-amber-400 underline font-mono"
                  >
                    https://policies.google.com/technologies/ads
                  </a>.
                </li>
                <li>
                  You can also manage personalized advertising choices across multiple industry networks via the Network Advertising Initiative (NAI) opt-out page at{' '}
                  <a
                    href="https://optout.networkadvertising.org"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-amber-400 underline font-mono"
                  >
                    optout.networkadvertising.org
                  </a>.
                </li>
              </ul>
            </section>

            <section className="bg-slate-900/40 p-6 rounded-2xl border border-slate-800/80">
              <h2 className="text-xl font-bold text-white mb-3">4. Cookies and Web Storage</h2>
              <p>
                Like any modern digital newsroom, {brandName} uses functional cookies and browser storage strictly to enhance your reading experience. These cookies store:
              </p>
              <ul className="list-disc pl-5 mt-2 space-y-1 text-xs sm:text-sm text-slate-300">
                <li>User reading preferences (e.g. Dark Mode vs. Light Mode)</li>
                <li>Regional edition selections (Jammu, Kashmir, Chenab Valley, Ladakh)</li>
                <li>Session security state to prevent Cross-Site Request Forgery (CSRF)</li>
              </ul>
              <p className="mt-3 text-xs text-slate-400">
                You can configure your browser to block or alert you about cookies; however, certain interactive regional features may not function optimally without them.
              </p>
            </section>

            <section className="bg-slate-900/40 p-6 rounded-2xl border border-slate-800/80">
              <h2 className="text-xl font-bold text-white mb-3">5. Data Subject Rights (GDPR, CCPA & DPDPA)</h2>
              <p>
                We respect your data rights under international data protection laws including the General Data Protection Regulation (GDPR), California Consumer Privacy Act (CCPA), and the Digital Personal Data Protection Act (DPDPA 2023):
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                <div className="p-4 rounded-xl bg-slate-800/50 border border-slate-700/60">
                  <div className="font-bold text-amber-400 text-sm mb-1">Right to Access & Portability</div>
                  <div className="text-xs text-slate-300">You have the right to request copies of your personal data held by our organization.</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-800/50 border border-slate-700/60">
                  <div className="font-bold text-amber-400 text-sm mb-1">Right to Rectification & Erasure</div>
                  <div className="text-xs text-slate-300">You may request that we correct inaccurate details or delete your subscriber records.</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-800/50 border border-slate-700/60">
                  <div className="font-bold text-amber-400 text-sm mb-1">Right to Restrict Processing</div>
                  <div className="text-xs text-slate-300">You have the right to request restriction of processing under certain legal conditions.</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-800/50 border border-slate-700/60">
                  <div className="font-bold text-amber-400 text-sm mb-1">Do Not Sell My Info</div>
                  <div className="text-xs text-slate-300">We do not sell, rent, or trade reader personal information to third parties.</div>
                </div>
              </div>
            </section>

            <section className="bg-slate-900/40 p-6 rounded-2xl border border-slate-800/80">
              <h2 className="text-xl font-bold text-white mb-3">6. Children’s Online Privacy Protection (COPPA)</h2>
              <p>
                Protecting children when using digital media is of supreme importance. {brandName} does not knowingly collect any Personal Identifiable Information from children under the age of 13. If you believe your child has provided personal information on our website, please contact us immediately and we will promptly purge such records.
              </p>
            </section>

            <section className="bg-slate-900/40 p-6 rounded-2xl border border-slate-800/80">
              <h2 className="text-xl font-bold text-white mb-3">7. Grievance Officer & Official Inquiries</h2>
              <p>
                In compliance with Rule 11 of the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021, reader grievances regarding privacy and content may be directed to our appointed officer:
              </p>
              <div className="mt-4 p-4 rounded-xl bg-slate-950/80 border border-slate-800">
                <div className="font-bold text-white text-sm">
                  {footerContact.grievance_officer_name || 'Adv. Bashir Ahmad'}
                </div>
                <div className="text-xs text-slate-400">Public Grievance Redressal Officer • {brandFullName}</div>
                <div className="text-xs font-mono text-amber-400 mt-2">
                  Email:{' '}
                  <a href={`mailto:${footerContact.email_grievance || 'grievance@kjcpl.site'}`} className="underline">
                    {footerContact.email_grievance || 'grievance@kjcpl.site'}
                  </a>
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>

      {/* Footer */}
      <SiteFooter lang={lang} theme={theme} contactSettings={footerContact} brandSettings={brand} />
    </div>
  );
}
