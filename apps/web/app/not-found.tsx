import Link from 'next/link';

export default function NotFound() {
  return (
    <html lang="en">
      <body className="bg-[#0B0F19] text-white antialiased">
        <div className="min-h-screen flex items-center justify-center bg-[#0B0F19] text-white px-4 font-sans">
          <div className="max-w-md w-full bg-slate-900/80 border border-slate-800 rounded-2xl p-8 text-center shadow-2xl">
            <div className="text-5xl mb-4">📰</div>
            <h1 className="text-4xl font-serif font-black text-amber-400 mb-2">404</h1>
            <h2 className="text-xl font-bold text-white mb-4">
              Page Not Found
            </h2>
            <p className="text-sm text-slate-400 mb-6 leading-relaxed">
              The requested dispatch or category could not be located on the news desk.
            </p>
            <Link
              href="/en"
              className="inline-flex items-center justify-center px-6 py-3 rounded-xl text-xs font-bold bg-amber-500 text-slate-950 hover:bg-amber-400 transition"
            >
              Return to Front Page
            </Link>
          </div>
        </div>
      </body>
    </html>
  );
}
