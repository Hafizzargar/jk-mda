import { authorizeEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';

const DEFAULT_PUBLIC_FIGURES = [
  {
    id: 'mehraj-malik',
    name: 'Mehraj Malik',
    title: 'MLA Doda',
    region: 'Chenab Valley',
    district: 'Doda',
    defaultDateline: 'DODA —',
    category: 'Politics',
    topics: ['Healthcare', 'Public Works', 'Roads', 'Electricity', 'Assembly'],
    searchQuery: 'Mehraj Malik Doda statement OR speech OR assembly',
    bio: 'Member of the Legislative Assembly (MLA) from Doda in Jammu & Kashmir, tracked for public statements, Assembly interventions, and district civic issues.',
    isMonitored: true,
    priority: 'high' as const,
    trackingMode: 'auto' as const,
    approvalPolicy: 'mandatory_review' as const,
  },
];

export async function GET(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.create');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const { service, user } = auth;
    const { data, error } = await service
      .from('site_settings')
      .select('value, updated_at')
      .eq('key', 'newsroom_public_figures')
      .maybeSingle();

    if (error) {
      console.error('[PublicFiguresAPI] Fetch error:', error);
      return Response.json({ error: error.message }, { status: 500 });
    }

    let figures = Array.isArray(data?.value) ? data.value : [];
    const hasMehrajMalik = figures.some(
      (fig: unknown) =>
        typeof fig === 'object' &&
        fig !== null &&
        ((fig as { id?: string }).id === 'mehraj-malik' ||
          /mehraj\s*malik/i.test(String((fig as { name?: string }).name || '')))
    );

    const updatedAtMs = typeof data?.updated_at === 'string' ? Date.parse(data.updated_at) : 0;
    const seedCutoffMs = Date.parse('2026-12-01T21:10:00Z');
    if (figures.length === 0 || (!hasMehrajMalik && (!Number.isFinite(updatedAtMs) || updatedAtMs < seedCutoffMs))) {
      figures = [
        ...DEFAULT_PUBLIC_FIGURES,
        ...figures.filter((fig: unknown) => (fig as { id?: string })?.id !== 'mehraj-malik'),
      ];
      await service.from('site_settings').upsert({
        key: 'newsroom_public_figures',
        description: 'Registry of prominent regional public figures and leaders monitored by Gemini AI for statement-driven news drafting',
        value: figures,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      });
    }

    return Response.json({
      figures,
      updatedAt: data?.updated_at || null,
    });
  } catch (err: any) {
    console.error('[PublicFiguresAPI] Unexpected error:', err);
    return Response.json({ error: err.message || 'Failed to fetch public figures.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await authorizeEmployeeRequest(request, 'article.create');
    if (!isEmployeeAuthorization(auth)) {
      return auth;
    }

    const { service, user } = auth;
    const body = await request.json();
    const { figures } = body;

    if (!Array.isArray(figures)) {
      return Response.json({ error: 'Payload must contain a "figures" array.' }, { status: 400 });
    }

    const { error: upsertErr } = await service.from('site_settings').upsert({
      key: 'newsroom_public_figures',
      description: 'Registry of prominent regional public figures and leaders monitored by Gemini AI for statement-driven news drafting',
      value: figures,
      updated_at: new Date().toISOString(),
      updated_by: user.id,
    });

    if (upsertErr) {
      console.error('[PublicFiguresAPI] Save error:', upsertErr);
      return Response.json({ error: upsertErr.message }, { status: 500 });
    }

    return Response.json({ success: true, count: figures.length });
  } catch (err: any) {
    console.error('[PublicFiguresAPI] Unexpected error:', err);
    return Response.json({ error: err.message || 'Failed to save public figures.' }, { status: 500 });
  }
}
