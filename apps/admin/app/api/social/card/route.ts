import { NextRequest } from 'next/server';
import { generateSocialCardResponse, NewsCardTemplateType } from '@/lib/social/card-generator';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const title = searchParams.get('title') || 'KJCPL Broadsheet News Dispatch';
  const category = searchParams.get('category');
  const district = searchParams.get('district');
  const imageUrl = searchParams.get('image');
  const date = searchParams.get('date');
  const typeParam = searchParams.get('type') as NewsCardTemplateType | null;
  const colorParam = searchParams.get('color') || searchParams.get('theme');
  const website = searchParams.get('website') || searchParams.get('domain');
  const logo = searchParams.get('logo');
  const excerpt = searchParams.get('excerpt');
  const content = searchParams.get('content');
  const isRandom =
    searchParams.get('random') === 'true' ||
    searchParams.get('random') === '1' ||
    colorParam === 'random';

  return await generateSocialCardResponse({
    title,
    category,
    district,
    imageUrl,
    date,
    excerpt,
    content,
    templateType: typeParam || 'auto',
    colorTheme: isRandom ? 'random' : colorParam,
    websiteDomain: website,
    logoUrl: logo,
  });
}
