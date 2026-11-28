import '../globals.css';
import type { Metadata, Viewport } from 'next';
import { permanentRedirect } from 'next/navigation';
import { headers } from 'next/headers';
import { SITE_URL, SITE_NAME, SITE_SHORT_NAME } from '@/lib/config';
import { safeJsonLd } from '@/lib/sanitize';

export function generateStaticParams() {
  return [{ lang: 'en' }];
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: 'cover',
};
import { createServerAnonClient } from '@/lib/supabase-server';
import { getTemplateTheme, type TemplateId } from '@/lib/templates';
import { ScrollToTop } from '@/components/navigation/ScrollToTop';
import { RouteNavigationFeedback } from '@/components/navigation/RouteNavigationFeedback';
import { DeferredFontStylesheets } from '@/components/navigation/DeferredFontStylesheets';
import { FestiveCelebrationOverlay } from '@/components/celebration/FestiveCelebrationOverlay';
import { ClientProtectionGuard } from '@/components/security/ClientProtectionGuard';
import { getBrandSettings } from '@/lib/brand';
import { DEFAULT_NAVBAR_SETTINGS, type NavbarBrandConfig } from '@/lib/navbar';
import { getFestiveSettings, type FestiveCelebrationSettings } from '@/lib/festive';
import { getCachedSiteSetting } from '@/lib/site-settings-cache';

export async function generateMetadata(): Promise<Metadata> {
  let brandName = SITE_SHORT_NAME;
  let brandFullName = SITE_NAME;
  let logo = '/kjcpl-emblem.png';
  let tagline = 'Independent verified journalism, breaking news, daily ground reporting, civic dispatches, and public affairs from Doda, Kishtwar, Poonch, Ramban, Bhaderwah, Leh, and across Jammu & Kashmir.';

  try {
    const supabase = createServerAnonClient();
    const brand = await getBrandSettings(supabase);
    if (brand.name) brandName = brand.name;
    if (brand.full_name) brandFullName = brand.full_name;
    if (brand.logo_url) logo = brand.logo_url;
  } catch (err) {
    console.warn('[RootLayout:generateMetadata] Fallback metadata:', err);
  }

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: `J&K News: Doda, Kishtwar, Ramban, Poonch, Leh | ${brandName}`,
      template: `%s | ${brandName}`,
    },
    description: tagline,
    authors: [
      { name: 'Hafez Zargar (Editor-in-Chief)', url: `${SITE_URL}/en` },
      { name: 'KJCPL Editorial Bureau', url: `${SITE_URL}/en` },
    ],
    creator: 'KJCPL News Network',
    publisher: brandFullName,
    alternates: {
      canonical: `${SITE_URL}/en`,
      languages: {
        en: `${SITE_URL}/en`,
        'x-default': `${SITE_URL}/en`,
      },
      types: {
        'application/rss+xml': `${SITE_URL}/feed.xml`,
      },
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    openGraph: {
      title: `J&K News: Doda, Kishtwar, Ramban, Poonch, Leh | ${brandName}`,
      description: tagline,
      url: `${SITE_URL}/en`,
      siteName: brandFullName,
      locale: 'en_IN',
      type: 'website',
      images: [
        {
          url: `${SITE_URL}/kcpjln-wide-banner.webp`,
          width: 1200,
          height: 630,
          alt: brandFullName,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `J&K News: Doda, Kishtwar, Ramban, Poonch, Leh | ${brandName}`,
      description: tagline,
      images: [`${SITE_URL}/kcpjln-wide-banner.webp`],
      site: '@kjcpl_news',
      creator: '@kjcpl_news',
    },
    icons: {
      icon: [
        { url: logo },
        { url: '/favicon.ico', sizes: 'any' },
      ],
      apple: [
        { url: logo, sizes: '180x180' },
      ],
      shortcut: logo,
    },
  };
}

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const resolvedParams = (await params) || {};
  const paramLang = resolvedParams.lang;
  if (paramLang && paramLang !== 'en') {
    permanentRedirect(`/en/${paramLang}`);
  }
  const lang = 'en';
  const dir = 'ltr';

  let activeTemplateId: TemplateId = 'classic-editorial';
  try {
    const supabase = createServerAnonClient();
    const settingValue = await getCachedSiteSetting<{ template_id?: string }>(supabase, 'active_template');
    const dbTemplateId = settingValue?.template_id as TemplateId | undefined;
    if (dbTemplateId) activeTemplateId = dbTemplateId;
  } catch (err) {
    console.warn('[RootLayout] Using fallback template:', err);
  }

  let festiveSettings: FestiveCelebrationSettings | null = null;
  let brandSettings: NavbarBrandConfig = DEFAULT_NAVBAR_SETTINGS.brand;
  try {
    const supabase = createServerAnonClient();
    const [fetchedFestive, fetchedBrand] = await Promise.all([
      getFestiveSettings(supabase),
      getBrandSettings(supabase),
    ]);
    festiveSettings = fetchedFestive;
    if (fetchedBrand) brandSettings = fetchedBrand;
  } catch (err) {
    console.warn('[RootLayout] Using fallback settings:', err);
  }

  const theme = getTemplateTheme(activeTemplateId);

  const orgJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'NewsMediaOrganization',
    name: brandSettings.full_name || 'Kashmir Jammu Chenab Pir Panjal Leh Network',
    alternateName: [brandSettings.name || 'KJCPL', `${brandSettings.name || 'KJCPL'} Truth`],
    url: `${SITE_URL}/en`,
    logo: `${SITE_URL}${brandSettings.logo_url || '/kcpjln-symbol.webp'}`,
    publishingPrinciples: `${SITE_URL}/en`,
    masthead: `${SITE_URL}/en`,
    diversityPolicy: `${SITE_URL}/en`,
    ethicsPolicy: `${SITE_URL}/en`,
    correctionsPolicy: `${SITE_URL}/en`,
    verificationFactCheckingPolicy: `${SITE_URL}/en`,
  };

  const websiteJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: brandSettings.full_name || 'Kashmir Jammu Chenab Pir Panjal Leh Network',
    alternateName: [brandSettings.name || 'KJCPL', 'kjcpl.site'],
    url: `${SITE_URL}/en`,
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${SITE_URL}/en?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };

  let nonce: string | undefined;
  try {
    const headersList = await headers();
    nonce = headersList.get('x-nonce') || undefined;
  } catch {
    // Nonce unavailable
  }
  const scriptNonce = typeof window === 'undefined' ? nonce : undefined;

  return (
    <html
      lang={lang}
      dir={dir}
      data-scroll-behavior="smooth"
      data-theme={theme.isDark ? 'dark' : 'light'}
      style={{ backgroundColor: theme.pageBgHex }}
      suppressHydrationWarning
    >
      <head>
        <script
          nonce={scriptNonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `(function(){try{window.__KJIN_BRAND__=${JSON.stringify(brandSettings)};localStorage.setItem('kjin_brand_config',JSON.stringify(${JSON.stringify(brandSettings)}));}catch(e){}})();`,
          }}
        />
        <script
          nonce={scriptNonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `(function(){try{document.addEventListener('contextmenu',function(e){var t=e.target;if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.isContentEditable))return;e.preventDefault();return false;},true);window.addEventListener('keydown',function(e){var k=e.key,c=e.ctrlKey||e.metaKey;if(k==='F12'||(e.shiftKey&&(k==='F10'||e.keyCode===121))){e.preventDefault();e.stopPropagation();return false;}if(c&&(e.shiftKey||e.altKey)&&['i','I','j','J','c','C','k','K'].indexOf(k)!==-1){e.preventDefault();e.stopPropagation();return false;}if(c&&['u','U','s','S','p','P'].indexOf(k)!==-1){e.preventDefault();e.stopPropagation();return false;}},true);}catch(e){}})();`,
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;900&family=Playfair+Display:ital,wght@0,600;0,700;0,900;1,600&family=Inter:wght@400;500;600;700&family=Merriweather:ital,wght@0,400;0,700;1,400&display=swap"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200"
        />
      </head>
      <body
        suppressHydrationWarning
        className={`min-h-screen w-full max-w-full ${theme.pageBgClass} ${theme.textPrimaryClass} ${theme.fontFamilyClass} ${theme.selectionClass} antialiased transition-colors duration-200`}
      >
        <script
          nonce={scriptNonce}
          suppressHydrationWarning
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(orgJsonLd) }}
        />
        <script
          nonce={scriptNonce}
          suppressHydrationWarning
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(websiteJsonLd) }}
        />
        <ScrollToTop />
        <RouteNavigationFeedback />
        <DeferredFontStylesheets />
        <ClientProtectionGuard />
        <FestiveCelebrationOverlay initialSettings={festiveSettings} />
        {children}
      </body>
    </html>
  );
}
