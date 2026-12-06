import { authenticateEmployeeRequest, isEmployeeAuthorization } from '@/lib/employee-server';
import {
  getThematicCatalog,
  THEMATIC_SOCIAL_POOLS,
  DISTRICT_SCENERY_POOLS,
} from '@/lib/social/thematic-images';

const EDIT_ROLES = ['owner', 'superadmin', 'admin', 'editor'];

export async function GET(request: Request) {
  try {
    const authorization = await authenticateEmployeeRequest(request);
    if (!isEmployeeAuthorization(authorization)) return authorization;

    const { data } = await authorization.service
      .from('site_settings')
      .select('value')
      .eq('key', 'social_thematic_image_pools')
      .maybeSingle();

    const catalog = getThematicCatalog(data?.value);

    return Response.json({
      success: true,
      categories: catalog,
      hasOverrides: Boolean(data?.value && (Object.keys(data.value.topics || {}).length > 0 || Object.keys(data.value.districts || {}).length > 0)),
      can_manage: EDIT_ROLES.includes(authorization.profile.role_key),
    });
  } catch (err: unknown) {
    console.error('[Social Images Settings GET Error]:', err);
    return Response.json(
      { error: 'Failed to retrieve social image categories.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const authorization = await authenticateEmployeeRequest(request);
    if (!isEmployeeAuthorization(authorization)) return authorization;

    if (!EDIT_ROLES.includes(authorization.profile.role_key)) {
      return Response.json(
        { error: 'You do not have permission to modify social image pools.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const { action, categoryId, categoryType, image, imageUrl } = body;

    // Fetch existing overrides
    const { data: existingData } = await authorization.service
      .from('site_settings')
      .select('value')
      .eq('key', 'social_thematic_image_pools')
      .maybeSingle();

    let overrides: {
      topics?: Record<string, { url: string; label: string }[]>;
      districts?: Record<string, { url: string; label: string }[]>;
      customCategories?: Record<
        string,
        { name: string; emoji?: string; description?: string; keywordsSample?: string; type?: 'topic' | 'district' }
      >;
    } = existingData?.value || { topics: {}, districts: {}, customCategories: {} };

    if (!overrides.topics) overrides.topics = {};
    if (!overrides.districts) overrides.districts = {};
    if (!overrides.customCategories) overrides.customCategories = {};

    if (action === 'create_category') {
      const rawName = (body.name || '').trim();
      if (!rawName) {
        return Response.json({ error: 'Category name is required.' }, { status: 400 });
      }
      const slugId = rawName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      if (!slugId) {
        return Response.json({ error: 'Category name must contain letters or numbers.' }, { status: 400 });
      }
      const catType: 'topic' | 'district' = body.categoryType === 'district' ? 'district' : 'topic';
      if (
        overrides.customCategories[slugId] ||
        THEMATIC_SOCIAL_POOLS.some((p) => p.domain === slugId) ||
        Boolean(DISTRICT_SCENERY_POOLS[slugId])
      ) {
        return Response.json({ error: `Category "${rawName}" already exists.` }, { status: 400 });
      }

      overrides.customCategories[slugId] = {
        name: rawName,
        emoji: (body.emoji || (catType === 'district' ? '📍' : '🖼️')).trim(),
        description: (body.description || `Custom visual asset pool for ${rawName}.`).trim(),
        keywordsSample: (body.keywordsSample || rawName.toLowerCase()).trim(),
        type: catType,
      };
      if (catType === 'district') {
        overrides.districts[slugId] = [];
      } else {
        overrides.topics[slugId] = [];
      }

      await authorization.service.from('site_settings').upsert({
        key: 'social_thematic_image_pools',
        value: overrides,
        updated_at: new Date().toISOString(),
      });

      return Response.json({
        success: true,
        categoryId: slugId,
        message: `Category "${rawName}" created! You can now paste or upload images into it.`,
        categories: getThematicCatalog(overrides),
      });
    }

    if (action === 'reset_all') {
      overrides = { topics: {}, districts: {} };
      await authorization.service.from('site_settings').upsert({
        key: 'social_thematic_image_pools',
        value: overrides,
        updated_at: new Date().toISOString(),
      });

      return Response.json({
        success: true,
        message: 'All visual asset pools have been reset to curated defaults.',
        categories: getThematicCatalog(null),
      });
    }

    if (action === 'reset_category') {
      if (!categoryId) {
        return Response.json({ error: 'categoryId is required for reset.' }, { status: 400 });
      }
      if (categoryType === 'district') {
        delete overrides.districts[categoryId];
      } else {
        delete overrides.topics[categoryId];
      }

      await authorization.service.from('site_settings').upsert({
        key: 'social_thematic_image_pools',
        value: overrides,
        updated_at: new Date().toISOString(),
      });

      return Response.json({
        success: true,
        message: `Category "${categoryId}" reset to default images.`,
        categories: getThematicCatalog(overrides),
      });
    }

    if (action === 'add') {
      if (!categoryId || !image?.url) {
        return Response.json({ error: 'categoryId and image with valid url are required.' }, { status: 400 });
      }

      const cleanUrl = image.url.trim();
      if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
        return Response.json({ error: 'Image URL must start with http:// or https://' }, { status: 400 });
      }

      const cleanLabel = (image.label || 'Custom Editorial Photo').trim();
      const targetPool = categoryType === 'district' ? overrides.districts : overrides.topics;

      // If no custom pool yet for this category, initialize it from defaults
      if (!targetPool[categoryId]) {
        if (categoryType === 'district') {
          targetPool[categoryId] = [...(DISTRICT_SCENERY_POOLS[categoryId] || [])];
        } else {
          const defaultTopic = THEMATIC_SOCIAL_POOLS.find((p) => p.domain === categoryId);
          targetPool[categoryId] = [...(defaultTopic?.images || [])];
        }
      }

      // Avoid exact duplicate URLs in same category
      if (targetPool[categoryId].some((img) => img.url === cleanUrl)) {
        return Response.json({ error: 'This image URL is already in this category pool.' }, { status: 400 });
      }

      targetPool[categoryId].push({ url: cleanUrl, label: cleanLabel });

      await authorization.service.from('site_settings').upsert({
        key: 'social_thematic_image_pools',
        value: overrides,
        updated_at: new Date().toISOString(),
      });

      return Response.json({
        success: true,
        message: `Image added to ${categoryId}.`,
        categories: getThematicCatalog(overrides),
      });
    }

    if (action === 'edit_label') {
      const cleanLabel = (body.newLabel || body.label || '').trim();
      if (!categoryId || !imageUrl || !cleanLabel) {
        return Response.json(
          { error: 'categoryId, imageUrl, and non-empty newLabel are required.' },
          { status: 400 }
        );
      }

      const targetPool = categoryType === 'district' ? overrides.districts : overrides.topics;

      if (!targetPool[categoryId]) {
        if (categoryType === 'district') {
          targetPool[categoryId] = [...(DISTRICT_SCENERY_POOLS[categoryId] || [])];
        } else {
          const defaultTopic = THEMATIC_SOCIAL_POOLS.find((p) => p.domain === categoryId);
          targetPool[categoryId] = [...(defaultTopic?.images || [])];
        }
      }

      const foundIndex = targetPool[categoryId].findIndex((img) => img.url === imageUrl);
      if (foundIndex !== -1) {
        targetPool[categoryId][foundIndex].label = cleanLabel;
      } else {
        // If not in existing array, push it
        targetPool[categoryId].push({ url: imageUrl, label: cleanLabel });
      }

      await authorization.service.from('site_settings').upsert({
        key: 'social_thematic_image_pools',
        value: overrides,
        updated_at: new Date().toISOString(),
      });

      return Response.json({
        success: true,
        message: `Image description updated successfully.`,
        categories: getThematicCatalog(overrides),
      });
    }

    if (action === 'update_image') {
      const oldUrl = (body.oldImageUrl || imageUrl || '').trim();
      const newUrl = (body.newImageUrl || image?.url || '').trim();
      const cleanLabel = (body.newLabel || body.label || image?.label || '').trim();

      if (!categoryId || !oldUrl || !newUrl || !cleanLabel) {
        return Response.json(
          { error: 'categoryId, oldImageUrl, newImageUrl, and non-empty newLabel are required.' },
          { status: 400 }
        );
      }

      if (!newUrl.startsWith('http://') && !newUrl.startsWith('https://')) {
        return Response.json({ error: 'Image URL must start with http:// or https://' }, { status: 400 });
      }

      const targetPool = categoryType === 'district' ? overrides.districts : overrides.topics;

      if (!targetPool[categoryId]) {
        if (categoryType === 'district') {
          targetPool[categoryId] = [...(DISTRICT_SCENERY_POOLS[categoryId] || [])];
        } else {
          const defaultTopic = THEMATIC_SOCIAL_POOLS.find((p) => p.domain === categoryId);
          targetPool[categoryId] = [...(defaultTopic?.images || [])];
        }
      }

      if (oldUrl !== newUrl && targetPool[categoryId].some((img) => img.url === newUrl)) {
        return Response.json({ error: 'This image URL already exists in this category pool.' }, { status: 400 });
      }

      const foundIndex = targetPool[categoryId].findIndex((img) => img.url === oldUrl);
      if (foundIndex !== -1) {
        targetPool[categoryId][foundIndex] = { url: newUrl, label: cleanLabel };
      } else {
        targetPool[categoryId].push({ url: newUrl, label: cleanLabel });
      }

      await authorization.service.from('site_settings').upsert({
        key: 'social_thematic_image_pools',
        value: overrides,
        updated_at: new Date().toISOString(),
      });

      return Response.json({
        success: true,
        message: oldUrl !== newUrl ? 'Image and summary updated successfully!' : 'Image summary updated successfully!',
        categories: getThematicCatalog(overrides),
      });
    }

    if (action === 'remove') {
      if (!categoryId || !imageUrl) {
        return Response.json({ error: 'categoryId and imageUrl are required.' }, { status: 400 });
      }

      const targetPool = categoryType === 'district' ? overrides.districts : overrides.topics;

      if (!targetPool[categoryId]) {
        if (categoryType === 'district') {
          targetPool[categoryId] = [...(DISTRICT_SCENERY_POOLS[categoryId] || [])];
        } else {
          const defaultTopic = THEMATIC_SOCIAL_POOLS.find((p) => p.domain === categoryId);
          targetPool[categoryId] = [...(defaultTopic?.images || [])];
        }
      }

      targetPool[categoryId] = targetPool[categoryId].filter((img) => img.url !== imageUrl);

      await authorization.service.from('site_settings').upsert({
        key: 'social_thematic_image_pools',
        value: overrides,
        updated_at: new Date().toISOString(),
      });

      return Response.json({
        success: true,
        message: `Image removed from ${categoryId}.`,
        categories: getThematicCatalog(overrides),
      });
    }

    return Response.json({ error: 'Invalid action.' }, { status: 400 });
  } catch (err: unknown) {
    console.error('[Social Images Settings POST Error]:', err);
    return Response.json(
      { error: 'Failed to update social image pools.' },
      { status: 500 }
    );
  }
}
