'use client';

import { useEffect, useState, useMemo, useRef, DragEvent, ChangeEvent } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/Button';
import { toast } from '@/components/Toast';

interface ImageItem {
  url: string;
  label: string;
}

interface ThematicCategory {
  id: string;
  type: 'topic' | 'district';
  name: string;
  emoji: string;
  description: string;
  keywordsSample: string;
  images: ImageItem[];
}

export default function SocialImagesSettingsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<ThematicCategory[]>([]);
  const [selectedId, setSelectedId] = useState<string>('accidents_collisions');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'topic' | 'district'>('all');
  const [canManage, setCanManage] = useState(false);

  // New Image Form State
  const [uploadMode, setUploadMode] = useState<'file' | 'url'>('file');
  const [newUrl, setNewUrl] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [addingImage, setAddingImage] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Card Preview Modal State
  const [previewImage, setPreviewImage] = useState<{ url: string; label: string; categoryName: string } | null>(null);

  // Edit Description / Summary Modal State
  const [editingImage, setEditingImage] = useState<{ url: string; label: string } | null>(null);
  const [editedLabel, setEditedLabel] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Reset confirmation state
  const [actionLoading, setActionLoading] = useState(false);

  // Create Custom Category Modal State
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatEmoji, setNewCatEmoji] = useState('🖼️');
  const [newCatType, setNewCatType] = useState<'topic' | 'district'>('topic');
  const [newCatKeywords, setNewCatKeywords] = useState('');
  const [isCreatingCat, setIsCreatingCat] = useState(false);

  // Close modals on Escape key
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setPreviewImage(null);
        setEditingImage(null);
        setCreateModalOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!newCatName.trim()) {
      toast.error('Please enter a category name.');
      return;
    }
    try {
      setIsCreatingCat(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const res = await fetch('/api/settings/social-images', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action: 'create_category',
          name: newCatName.trim(),
          emoji: newCatEmoji.trim() || (newCatType === 'district' ? '📍' : '🖼️'),
          categoryType: newCatType,
          keywordsSample: newCatKeywords.trim() || newCatName.trim().toLowerCase(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Failed to create category.');
        return;
      }

      setCategories(data.categories || []);
      if (data.categoryId) {
        setSelectedId(data.categoryId);
        setFilterType('all');
      }
      setCreateModalOpen(false);
      setNewCatName('');
      setNewCatKeywords('');
      toast.success(data.message || 'Category created! Paste or upload images now.');
    } catch {
      toast.error('Failed to create custom category.');
    } finally {
      setIsCreatingCat(false);
    }
  }

  async function handleUploadFile(file: File) {
    if (!file.type.startsWith('image/')) {
      toast.error('Please upload a valid image file (JPG, PNG, WebP, AVIF).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('File size exceeds the 10 MB limit.');
      return;
    }

    try {
      setIsUploading(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to upload image from system.');
      }

      setNewUrl(data.url);
      setUploadedFileName(file.name);
      if (!newLabel.trim()) {
        const cleanName = file.name
          .replace(/\.[^/.]+$/, '')
          .replace(/[-_]/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase());
        setNewLabel(cleanName);
      }
      toast.success('Photo uploaded from your system successfully!');
    } catch (err: any) {
      toast.error(err?.message || 'Upload failed');
    } finally {
      setIsUploading(false);
    }
  }

  async function loadData() {
    try {
      setLoading(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const res = await fetch('/api/settings/social-images', {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (!res.ok) {
        if (res.status === 401) {
          router.push('/login');
          return;
        }
        throw new Error('Failed to load image pools');
      }

      const json = await res.json();
      if (json.categories) {
        setCategories(json.categories);
        setCanManage(Boolean(json.can_manage));
        if (json.categories.length > 0 && !selectedId) {
          setSelectedId(json.categories[0].id);
        }
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error loading social image pools');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  const filteredCategories = useMemo(() => {
    return categories.filter((cat) => {
      if (filterType !== 'all' && cat.type !== filterType) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        cat.name.toLowerCase().includes(q) ||
        cat.id.toLowerCase().includes(q) ||
        cat.description.toLowerCase().includes(q) ||
        cat.keywordsSample.toLowerCase().includes(q)
      );
    });
  }, [categories, filterType, searchQuery]);

  const activeCategory = useMemo(() => {
    return categories.find((c) => c.id === selectedId) || categories[0];
  }, [categories, selectedId]);

  async function handleAddImage(e: React.FormEvent) {
    e.preventDefault();
    if (!newUrl.trim()) {
      toast.error('Please enter a valid image URL.');
      return;
    }

    try {
      setAddingImage(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const res = await fetch('/api/settings/social-images', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action: 'add',
          categoryId: activeCategory.id,
          categoryType: activeCategory.type,
          image: {
            url: newUrl.trim(),
            label: newLabel.trim() || `${activeCategory.name} Photo`,
          },
        }),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(json.message || 'Image added successfully!');
        setCategories(json.categories);
        setNewUrl('');
        setNewLabel('');
      } else {
        toast.error(json.error || 'Failed to add image.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error adding image.');
    } finally {
      setAddingImage(false);
    }
  }

  async function handleRemoveImage(url: string) {
    if (!confirm('Are you sure you want to remove this background image from this category pool?')) {
      return;
    }

    try {
      setActionLoading(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const res = await fetch('/api/settings/social-images', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action: 'remove',
          categoryId: activeCategory.id,
          categoryType: activeCategory.type,
          imageUrl: url,
        }),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        toast.success('Image removed from pool.');
        setCategories(json.categories);
      } else {
        toast.error(json.error || 'Failed to remove image.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error removing image.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleSaveEditedLabel(e: React.FormEvent) {
    e.preventDefault();
    if (!editingImage || !editedLabel.trim()) {
      toast.error('Please enter a description or summary for the image.');
      return;
    }

    try {
      setIsSavingEdit(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const res = await fetch('/api/settings/social-images', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action: 'edit_label',
          categoryId: activeCategory.id,
          categoryType: activeCategory.type,
          imageUrl: editingImage.url,
          newLabel: editedLabel.trim(),
        }),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        toast.success('Image summary updated! AI will now use this description to match news.');
        setCategories(json.categories);
        setEditingImage(null);
      } else {
        toast.error(json.error || 'Failed to update image summary.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error updating summary.');
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function handleResetCategory() {
    if (!confirm(`Reset all images for "${activeCategory.name}" to the curated defaults?`)) {
      return;
    }

    try {
      setActionLoading(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const res = await fetch('/api/settings/social-images', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action: 'reset_category',
          categoryId: activeCategory.id,
          categoryType: activeCategory.type,
        }),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(json.message || 'Category reset to defaults.');
        setCategories(json.categories);
      } else {
        toast.error(json.error || 'Failed to reset category.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error resetting category.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleResetAll() {
    if (!confirm('Reset ALL categories and districts to the curated defaults? Any custom added images will be cleared.')) {
      return;
    }

    try {
      setActionLoading(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const res = await fetch('/api/settings/social-images', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          action: 'reset_all',
        }),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(json.message || 'All pools reset to defaults.');
        setCategories(json.categories);
      } else {
        toast.error(json.error || 'Failed to reset pools.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error resetting all pools.');
    } finally {
      setActionLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-4 sm:p-6 lg:p-8">
      {/* Top Header */}
      <div className="max-w-7xl mx-auto mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-cyan-600 dark:text-cyan-400 uppercase mb-1">
              <span>Broadsheet Automation</span>
              <span>•</span>
              <span>Social Visual Assets</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-3">
              <span>🖼️ Social News Card Backgrounds</span>
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Preview, add, and remove the authentic background photos used when generating 1080×1080 news cards for Instagram and Facebook.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <Button
              size="sm"
              onClick={() => setCreateModalOpen(true)}
              disabled={actionLoading}
              className="text-xs bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
            >
              ➕ Create Category
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleResetAll}
              disabled={actionLoading}
              className="text-xs text-rose-300 border-rose-800/40 hover:bg-rose-950/40"
            >
              🔄 Reset All to Defaults
            </Button>
            <Link href="/articles">
              <Button variant="secondary" size="sm" className="text-xs">
                Back to Articles
              </Button>
            </Link>
          </div>
        </div>

        {/* Editorial Policy Reminder Banner */}
        <div className="mt-4 p-3.5 bg-cyan-950/20 border border-cyan-800/30 rounded-xl flex items-start gap-3">
          <span className="text-xl">🛡️</span>
          <div className="text-xs leading-relaxed text-cyan-200/90">
            <strong className="text-cyan-300 font-semibold">Strict Editorial Zero-People Policy:</strong> All backgrounds stamped behind news cards must feature pure landscapes, roads, emergency lights, architecture, or people-free equipment. Never add stock photos with identifiable human faces or people.
          </div>
        </div>
      </div>

      {loading ? (
        <div className="max-w-7xl mx-auto py-24 text-center">
          <div className="inline-block w-8 h-8 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin mb-4" />
          <p className="text-sm text-slate-400">Loading visual asset catalog...</p>
        </div>
      ) : (
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Category Navigation Tabs & Search */}
          <div className="lg:col-span-4 bg-slate-900/60 border border-slate-800 rounded-2xl p-4 sticky top-6">
            <div className="mb-4">
              <input
                type="text"
                placeholder="Search categories or keywords..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full px-3.5 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            {/* Type Filter Pills */}
            <div className="flex gap-1.5 p-1 bg-slate-950/80 rounded-lg mb-3 border border-slate-800/60 text-xs font-medium">
              <button
                type="button"
                onClick={() => setFilterType('all')}
                className={`flex-1 py-1 rounded text-center transition ${
                  filterType === 'all' ? 'bg-cyan-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                All ({categories.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterType('topic')}
                className={`flex-1 py-1 rounded text-center transition ${
                  filterType === 'topic' ? 'bg-cyan-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Topics ({categories.filter((c) => c.type === 'topic').length})
              </button>
              <button
                type="button"
                onClick={() => setFilterType('district')}
                className={`flex-1 py-1 rounded text-center transition ${
                  filterType === 'district' ? 'bg-cyan-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Districts ({categories.filter((c) => c.type === 'district').length})
              </button>
            </div>

            {/* Category List */}
            <div className="space-y-1 max-h-[620px] overflow-y-auto pr-1">
              {filteredCategories.map((cat) => {
                const isSelected = cat.id === activeCategory?.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedId(cat.id)}
                    className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left text-xs transition border ${
                      isSelected
                        ? 'bg-cyan-950/60 border-cyan-500/50 text-white font-semibold shadow-sm'
                        : 'border-transparent hover:bg-slate-800/50 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <span className="text-base">{cat.emoji}</span>
                      <span className="truncate">{cat.name}</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 text-[10px] rounded-full shrink-0 font-medium ${
                        isSelected
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {cat.images.length} {cat.images.length === 1 ? 'img' : 'imgs'}
                    </span>
                  </button>
                );
              })}

              {filteredCategories.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-500">
                  No matching categories found.
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Active Category Gallery & Add Form */}
          <div className="lg:col-span-8 space-y-6">
            {activeCategory && (
              <>
                {/* Active Category Header Card */}
                <div className="p-5 bg-slate-900/80 border border-slate-800 rounded-2xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="text-3xl p-2 bg-slate-800/80 rounded-xl border border-slate-700/60">
                        {activeCategory.emoji}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-xl font-bold text-white">{activeCategory.name}</h2>
                          <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded bg-slate-800 text-cyan-300 border border-cyan-800/40">
                            {activeCategory.type === 'district' ? 'District Scenery' : 'Journalistic Domain'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">{activeCategory.description}</p>
                      </div>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleResetCategory}
                      disabled={actionLoading}
                      className="text-xs text-amber-300 border-amber-800/40 hover:bg-amber-950/40 shrink-0"
                    >
                      Reset Category to Defaults
                    </Button>
                  </div>

                  {activeCategory.keywordsSample && (
                    <div className="mt-4 pt-3 border-t border-slate-800/60 flex items-center gap-2 text-xs text-slate-400">
                      <span className="text-slate-500 font-medium shrink-0">Sample Triggers:</span>
                      <span className="font-mono text-[11px] text-slate-300 truncate">
                        {activeCategory.keywordsSample}
                      </span>
                    </div>
                  )}
                </div>

                {/* Active Image Pool Grid */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-slate-300 flex items-center gap-2">
                      <span>Active Images in Pool ({activeCategory.images.length})</span>
                      <span className="text-xs font-normal text-slate-500">
                        — Automatically rotated across consecutive articles
                      </span>
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {activeCategory.images.map((img, idx) => (
                      <div
                        key={`${img.url}-${idx}`}
                        className="group relative bg-slate-900 border border-slate-800 rounded-xl overflow-hidden flex flex-col hover:border-slate-700 transition"
                      >
                        {/* Image Box */}
                        <div className="relative aspect-[16/10] bg-slate-950 overflow-hidden">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={img.url}
                            alt={img.label}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            loading="lazy"
                          />

                          {/* Quick Preview Overlay Button */}
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewImage({
                                url: img.url,
                                label: img.label,
                                categoryName: activeCategory.name,
                              })
                            }
                            className="absolute top-2.5 right-2.5 px-2.5 py-1 bg-slate-950/80 backdrop-blur border border-slate-700/80 rounded-md text-[11px] font-medium text-white opacity-0 group-hover:opacity-100 transition shadow hover:bg-cyan-600 hover:border-cyan-500"
                          >
                            👁️ Preview News Card
                          </button>

                          <div className="absolute bottom-2 left-2">
                            <span className="px-2 py-0.5 bg-slate-950/80 backdrop-blur rounded text-[10px] text-slate-300 border border-slate-700/50">
                              Slot #{idx + 1}
                            </span>
                          </div>
                        </div>

                        {/* Details & Actions */}
                        <div className="p-3.5 flex-1 flex flex-col justify-between">
                          <div>
                            <p className="text-xs font-medium text-slate-200 leading-snug line-clamp-2">
                              {img.label}
                            </p>
                            <a
                              href={img.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] text-cyan-400 hover:underline mt-1 inline-block truncate max-w-full"
                            >
                              Open high-res original ↗
                            </a>
                          </div>

                          <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewImage({
                                  url: img.url,
                                  label: img.label,
                                  categoryName: activeCategory.name,
                                })
                              }
                              className="text-xs text-slate-400 hover:text-cyan-400 transition"
                            >
                              Card Preview
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingImage({ url: img.url, label: img.label });
                                setEditedLabel(img.label);
                              }}
                              className="text-xs text-amber-400 hover:text-amber-300 hover:underline transition font-medium"
                            >
                              ✏️ Edit Summary
                            </button>

                            <button
                              type="button"
                              onClick={() => handleRemoveImage(img.url)}
                              disabled={actionLoading}
                              className="text-xs text-rose-400 hover:text-rose-300 hover:underline transition"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {activeCategory.images.length === 0 && (
                    <div className="p-12 text-center bg-slate-900/40 border border-dashed border-slate-800 rounded-xl text-slate-400 text-xs">
                      No images in this category. Add an image below or click "Reset Category to Defaults".
                    </div>
                  )}
                </div>

                {/* Add Image Form Card with Dual Upload Mode & Photo Sizing Specs */}
                <div className="p-5 bg-slate-900 border border-slate-800 rounded-2xl space-y-4">
                  {/* Header & Specs Banner */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-800/80">
                    <div>
                      <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                        <span>➕ Add Background Photo to {activeCategory.name}</span>
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Upload directly from your computer or paste an external image link.
                      </p>
                    </div>

                    {/* Sizing & Formatting Quick Guide Pill */}
                    <div className="p-3 bg-slate-950/80 rounded-xl border border-cyan-900/40 text-[11px] text-slate-300 space-y-1 sm:max-w-xs shrink-0">
                      <div className="font-bold text-cyan-400 flex items-center gap-1.5">
                        <span>📐 Photo Size Guidelines</span>
                      </div>
                      <div className="text-slate-300 flex items-center justify-between gap-2">
                        <span>Optimal Resolution:</span>
                        <span className="font-mono text-white font-semibold">1080 × 1080 (Square)</span>
                      </div>
                      <div className="text-slate-400 flex items-center justify-between gap-2">
                        <span>Landscape Format:</span>
                        <span className="font-mono text-slate-300">1200 × 800+ px</span>
                      </div>
                      <div className="text-slate-400 flex items-center justify-between gap-2">
                        <span>Allowed Formats:</span>
                        <span className="font-mono text-slate-300">JPG, PNG, WebP (≤10 MB)</span>
                      </div>
                      <div className="text-amber-400/90 text-[10px] pt-1 border-t border-slate-800 flex items-center gap-1">
                        <span>⚠️</span> Strict 0 People / No Faces / No Hands policy
                      </div>
                    </div>
                  </div>

                  {/* Mode Tabs: Upload vs URL */}
                  <div className="flex items-center gap-2 p-1 bg-slate-950 rounded-xl border border-slate-800 w-fit">
                    <button
                      type="button"
                      onClick={() => setUploadMode('file')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                        uploadMode === 'file'
                          ? 'bg-cyan-600 text-white shadow-xs'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <span>💻 Upload from Computer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setUploadMode('url')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                        uploadMode === 'url'
                          ? 'bg-cyan-600 text-white shadow-xs'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <span>🔗 Paste Web URL</span>
                    </button>
                  </div>

                  {/* Mode 1: File Upload Dropzone */}
                  {uploadMode === 'file' && (
                    <div>
                      <input
                        type="file"
                        ref={fileInputRef}
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        className="hidden"
                        onChange={(e: ChangeEvent<HTMLInputElement>) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadFile(file);
                        }}
                      />

                      <div
                        onDragOver={(e: DragEvent<HTMLDivElement>) => {
                          e.preventDefault();
                          setIsDragging(true);
                        }}
                        onDragLeave={() => setIsDragging(false)}
                        onDrop={(e: DragEvent<HTMLDivElement>) => {
                          e.preventDefault();
                          setIsDragging(false);
                          const file = e.dataTransfer.files?.[0];
                          if (file) handleUploadFile(file);
                        }}
                        onClick={() => fileInputRef.current?.click()}
                        className={`p-6 sm:p-8 rounded-xl border-2 border-dashed text-center cursor-pointer transition ${
                          isDragging
                            ? 'border-cyan-400 bg-cyan-950/20'
                            : 'border-slate-800 hover:border-slate-700 bg-slate-950/50 hover:bg-slate-950'
                        }`}
                      >
                        {isUploading ? (
                          <div className="space-y-2 py-2">
                            <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mx-auto" />
                            <p className="text-xs text-cyan-300 font-medium">Uploading image to storage...</p>
                            <p className="text-[11px] text-slate-500">Please wait while the photo is prepared</p>
                          </div>
                        ) : newUrl && uploadedFileName ? (
                          <div className="space-y-2 py-1">
                            <div className="w-9 h-9 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center mx-auto text-lg">
                              ✓
                            </div>
                            <p className="text-xs text-emerald-400 font-semibold">{uploadedFileName}</p>
                            <p className="text-[11px] text-slate-400">
                              Uploaded successfully! Click to choose a different photo from your computer.
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 flex items-center justify-center mx-auto text-xl shadow-xs">
                              📁
                            </div>
                            <div>
                              <p className="text-xs font-semibold text-slate-200">
                                Click to select a photo from your computer or phone
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                or drag and drop image file directly here (JPG, PNG, WebP up to 10 MB)
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Mode 2: Web URL Input */}
                  {uploadMode === 'url' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Image Web URL <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="url"
                        placeholder="https://images.unsplash.com/photo-..."
                        value={newUrl}
                        onChange={(e) => {
                          setNewUrl(e.target.value);
                          setUploadedFileName(null);
                        }}
                        className="w-full px-3.5 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-200 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  )}

                  {/* Shared Form Fields: Label, Live Preview & Submit */}
                  <form onSubmit={handleAddImage} className="space-y-4 pt-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Descriptive Label / Location
                      </label>
                      <input
                        type="text"
                        placeholder={`e.g. ${activeCategory.name} Landscape at Dawn`}
                        value={newLabel}
                        onChange={(e) => setNewLabel(e.target.value)}
                        className="w-full px-3.5 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-200 placeholder-slate-600 focus:outline-none focus:border-cyan-500"
                      />
                      <p className="text-[10px] text-slate-500 mt-1">
                        This label helps editors know where and what the photo shows.
                      </p>
                    </div>

                    {/* Instant Preview Box */}
                    {newUrl && (
                      <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3 truncate">
                          <div className="w-16 h-16 bg-slate-900 rounded-lg overflow-hidden shrink-0 border border-slate-800">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={newUrl}
                              alt="Preview"
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = 'none';
                              }}
                            />
                          </div>
                          <div className="text-xs truncate">
                            <div className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-emerald-400" />
                              <span className="text-emerald-400 font-semibold">Ready to add to pool</span>
                            </div>
                            <p className="text-[11px] text-slate-400 truncate max-w-sm mt-0.5">{newLabel || 'Untitled Photo'}</p>
                            <p className="text-[10px] text-slate-600 truncate max-w-sm">{newUrl}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewImage({
                                url: newUrl,
                                label: newLabel || activeCategory.name,
                                categoryName: activeCategory.name,
                              })
                            }
                            className="px-2.5 py-1.5 text-xs text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-700/60 rounded-lg transition"
                          >
                            👁️ Card Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setNewUrl('');
                              setUploadedFileName(null);
                            }}
                            className="text-xs text-rose-400 hover:text-rose-300 p-1"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end pt-2">
                      <Button
                        type="submit"
                        size="sm"
                        disabled={addingImage || isUploading || !newUrl.trim()}
                        className="bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold px-5"
                      >
                        {addingImage ? 'Adding to Pool...' : `+ Add Photo to ${activeCategory.name}`}
                      </Button>
                    </div>
                  </form>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Interactive 1080x1080 News Card Preview Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-sm overflow-y-auto animate-fadeIn"
          onClick={() => setPreviewImage(null)}
        >
          {/* Floating High-Visibility Close Button */}
          <button
            type="button"
            onClick={() => setPreviewImage(null)}
            className="fixed top-3 right-3 sm:top-5 sm:right-5 z-[60] w-10 h-10 bg-slate-800/95 hover:bg-slate-700 text-white rounded-full flex items-center justify-center text-lg font-bold shadow-2xl border border-slate-600 transition"
            title="Close Preview (or press Esc)"
          >
            ✕
          </button>

          <div
            className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 shadow-2xl relative my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-3">
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>📰 Live News Card Rendering</span>
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">{previewImage.categoryName} • {previewImage.label}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg text-lg"
              >
                ✕
              </button>
            </div>

            {/* Simulated 1080x1080 Satori News Card - Responsive to Viewport Height */}
            <div className="relative aspect-square max-h-[55vh] w-full rounded-xl overflow-hidden border border-cyan-500/30 shadow-2xl bg-slate-950 flex flex-col justify-between p-5 sm:p-6 mx-auto">
              {/* Background Photo */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewImage.url}
                alt={previewImage.label}
                className="absolute inset-0 w-full h-full object-cover"
              />

              {/* Editorial Gradient & Mesh Overlays */}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/80 to-slate-950/40" />
              <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-transparent to-slate-950/70" />

              {/* Card Header (Masthead & Category Badge) */}
              <div className="relative z-10 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-cyan-500 flex items-center justify-center font-bold text-slate-950 text-sm shadow">
                    K
                  </div>
                  <div>
                    <span className="text-xs font-black tracking-widest uppercase text-white block">
                      KJCPL NEWS
                    </span>
                    <span className="text-[9px] font-semibold tracking-wider text-cyan-400 uppercase">
                      VERIFIED DISPATCH
                    </span>
                  </div>
                </div>

                <span className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 shadow">
                  {previewImage.categoryName}
                </span>
              </div>

              {/* Card Body (Headline & Dateline) */}
              <div className="relative z-10 space-y-2 sm:space-y-3">
                <div className="text-[10px] sm:text-[11px] font-mono font-semibold tracking-wider text-cyan-300 uppercase">
                  SRINAGAR • {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </div>

                <h3 className="text-sm sm:text-base font-extrabold text-white leading-snug drop-shadow-md line-clamp-3">
                  Administrative Review Greenlights Multi-Crore Regional Development Package in High-Level Meeting
                </h3>

                <p className="text-[11px] sm:text-xs text-slate-300 line-clamp-2 leading-relaxed drop-shadow">
                  High-level administrative committee convened today to review infrastructure benchmarks, approving priority civic works across regional corridors.
                </p>

                {/* Footer Strip */}
                <div className="pt-2 sm:pt-3 border-t border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400">
                  <span className="font-semibold text-slate-300">kjcpl.site/news</span>
                  <span className="text-cyan-400 font-mono">BROADSHEET VERIFIED</span>
                </div>
              </div>
            </div>

            <div className="mt-4 flex justify-between items-center">
              <span className="text-[11px] text-slate-500">Press Esc or click anywhere outside to close</span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPreviewImage(null)}
                className="text-xs"
              >
                Close Preview
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Image Description / Summary Modal */}
      {editingImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm overflow-y-auto animate-fadeIn"
          onClick={() => setEditingImage(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-6 shadow-2xl relative my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>✏️ Edit Image Summary for AI Matching</span>
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Describe what is happening in this image. AI uses this text to select this photo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingImage(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg text-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEditedLabel} className="space-y-4">
              {/* Image Preview Thumbnail */}
              <div className="flex items-center gap-3 p-3 bg-slate-950 border border-slate-800 rounded-xl">
                <div className="w-20 h-20 rounded-lg overflow-hidden bg-slate-900 border border-slate-800 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={editingImage.url}
                    alt="Target Photo"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="text-xs truncate">
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-cyan-950/80 text-cyan-400 border border-cyan-800/60">
                    {activeCategory.name}
                  </span>
                  <p className="text-[10px] text-slate-500 truncate max-w-xs mt-1">
                    {editingImage.url}
                  </p>
                </div>
              </div>

              {/* Summary Textarea */}
              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                  Image Summary & Search Keywords <span className="text-cyan-400">*</span>
                </label>
                <textarea
                  rows={4}
                  value={editedLabel}
                  onChange={(e) => setEditedLabel(e.target.value)}
                  placeholder="e.g. Two-Vehicle Head-On Crash & Severe Side Impact Collision. Use for highway car accidents, vehicular damage, collision between two cars without fatalities."
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-950 border border-slate-800 rounded-xl text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500 leading-relaxed"
                  required
                />
                <div className="mt-2 p-2.5 bg-cyan-950/30 border border-cyan-800/40 rounded-lg text-[11px] text-cyan-300/90 leading-relaxed">
                  💡 <strong>How AI uses this:</strong> When news arrives (e.g. &quot;Two cars collide on Jammu highway&quot;), the AI matches words in the news with the summary you write here. Writing exact terms like &quot;head-on collision&quot;, &quot;damaged car&quot;, or &quot;highway accident&quot; helps the AI choose this exact photo every time!
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-800/80">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setEditingImage(null)}
                  disabled={isSavingEdit}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSavingEdit || !editedLabel.trim()}
                  className="bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold px-4"
                >
                  {isSavingEdit ? 'Saving...' : '💾 Save Summary'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Create Custom Category Modal */}
      {createModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setCreateModalOpen(false)}
        >
          <div
            className="relative max-w-md w-full bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden shadow-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <span>➕</span>
                <span>Create Custom Visual Category</span>
              </h3>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleCreateCategory} className="space-y-4">
              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-3 space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Category Name *</label>
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="e.g. Bridges & Flyovers"
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-cyan-500"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Emoji</label>
                  <input
                    type="text"
                    value={newCatEmoji}
                    onChange={(e) => setNewCatEmoji(e.target.value)}
                    placeholder="🖼️"
                    className="w-full px-3 py-2 text-xs text-center bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Category Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewCatType('topic')}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border transition ${
                      newCatType === 'topic'
                        ? 'bg-cyan-600/20 border-cyan-500 text-cyan-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    🏷️ Topic / Event
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewCatType('district')}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border transition ${
                      newCatType === 'district'
                        ? 'bg-cyan-600/20 border-cyan-500 text-cyan-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    📍 District / Place
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Keywords (comma-separated)</label>
                <input
                  type="text"
                  value={newCatKeywords}
                  onChange={(e) => setNewCatKeywords(e.target.value)}
                  placeholder="e.g. bridge, viaduct, flyover, overpass"
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-800">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setCreateModalOpen(false)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isCreatingCat || !newCatName.trim()}
                  className="bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
                >
                  {isCreatingCat ? 'Creating...' : 'Create & Add Images'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
