import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Eye,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ARTWORK_CATEGORIES } from '../data/demoAssets';
import type { ArtworkItem } from '../types/studio';
import { filterArtworks, formatBytes } from '../utils/geometry';

interface ArtworkManagerViewProps {
  artworks: ArtworkItem[];
  onUploadArtworks: (files: File[], category: string) => Promise<void>;
  onUpdateArtwork: (id: string, patch: Partial<ArtworkItem>) => void;
  onDeleteArtwork: (id: string) => void;
  onSendToStudio: (art: ArtworkItem) => void;
}

export const ArtworkManagerView: React.FC<ArtworkManagerViewProps> = ({
  artworks,
  onUploadArtworks,
  onUpdateArtwork,
  onDeleteArtwork,
  onSendToStudio,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [uploadCategory, setUploadCategory] = useState('Custom');
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [previewArt, setPreviewArt] = useState<ArtworkItem | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => filterArtworks(artworks, search, category), [artworks, search, category]);

  const handleFiles = async (files: File[]) => {
    const valid = files.filter((f) =>
      ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].includes(f.type) ||
      /\.(png|jpe?g|webp|svg)$/i.test(f.name)
    );
    if (valid.length === 0) return;
    setIsUploading(true);
    try {
      await onUploadArtworks(valid, uploadCategory);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-white p-6 lg:p-10">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) void handleFiles(files);
          e.target.value = '';
        }}
      />

      <div className="max-w-[1160px] mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-semibold tracking-tight text-neutral-900">Artwork Manager</h1>
            <p className="text-sm text-neutral-500 mt-1 tabular-nums">
              {artworks.length} Garskin designs stored locally. Supports JPG, JPEG, PNG, WEBP, and batch uploads (100+ files).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Category for uploaded artwork"
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value)}
              className="px-3 py-2 text-xs font-medium border border-neutral-200 rounded-xl bg-white"
            >
              {ARTWORK_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>
                  Upload to: {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={isUploading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-xl hover:bg-neutral-800 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              {isUploading ? 'Uploading...' : 'Batch Upload'}
            </button>
          </div>
        </div>

        {/* Drag and Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void handleFiles(Array.from(e.dataTransfer.files));
          }}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
          }}
          className={`border border-dashed rounded-2xl py-8 px-6 text-center transition-colors cursor-pointer ${
            isDragging
              ? 'border-blue-600 bg-blue-50/60'
              : 'border-neutral-300 bg-neutral-50/60 hover:bg-neutral-50'
          }`}
        >
          <Upload className="w-5 h-5 text-neutral-500 mx-auto mb-2" />
          <p className="text-sm font-medium text-neutral-800">
            Drag and drop 1 or 100+ Garskin artwork files here
          </p>
          <p className="text-xs text-neutral-500 mt-1">
            Original aspect ratios are preserved strictly without auto-stretching.
          </p>
        </div>

        {/* Search & Category Tabs */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search artwork by name, filename, category, or tag..."
              aria-label="Search artwork"
              className="w-full pl-10 pr-4 py-2 text-sm border border-neutral-200 rounded-xl focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {ARTWORK_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                  category === cat
                    ? 'bg-neutral-900 text-white'
                    : 'bg-neutral-100 text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Artwork Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {filtered.map((art) => (
            <div
              key={art.id}
              className="group bg-white border border-neutral-200 rounded-2xl overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => setPreviewArt(art)}
                className="relative aspect-[3/4] bg-neutral-100 overflow-hidden"
                aria-label={`Preview ${art.name}`}
              >
                <img
                  src={art.dataUrl}
                  alt={art.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-white/90 text-neutral-800 border border-neutral-200 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Eye className="w-3.5 h-3.5" />
                </span>
              </button>
              <div className="p-3 flex flex-col gap-1.5 flex-1">
                {editingId === art.id ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="flex-1 min-w-0 px-2 py-1 text-xs border border-blue-500 rounded"
                    />
                    <button
                      type="button"
                      aria-label="Save artwork name"
                      onClick={() => {
                        if (editName.trim()) onUpdateArtwork(art.id, { name: editName.trim() });
                        setEditingId(null);
                      }}
                      className="p-1 text-blue-600"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="text-xs font-semibold text-neutral-900 truncate">{art.name}</div>
                )}
                <div className="text-[11px] text-neutral-500 tabular-nums truncate">
                  {art.category} · {art.width}×{art.height}
                </div>
                <div className="flex items-center justify-between gap-1 pt-2 mt-auto border-t border-neutral-100">
                  <button
                    type="button"
                    onClick={() => onSendToStudio(art)}
                    className="text-[11px] font-medium text-blue-600 hover:underline whitespace-nowrap"
                  >
                    Use in Studio
                  </button>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      aria-label={`Rename ${art.name}`}
                      onClick={() => {
                        setEditingId(art.id);
                        setEditName(art.name);
                      }}
                      className="p-1 text-neutral-400 hover:text-neutral-900 rounded"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${art.name}`}
                      onClick={() => onDeleteArtwork(art.id)}
                      className="p-1 text-neutral-400 hover:text-red-600 rounded"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="py-12 text-center border border-dashed border-neutral-200 rounded-2xl text-sm text-neutral-500">
            No artwork matches your search or category filter.
          </div>
        )}
      </div>

      {/* Preview Modal */}
      {previewArt && (
        <div
          role="dialog"
          aria-label="Artwork preview"
          className="fixed inset-0 bg-black/55 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={() => setPreviewArt(null)}
        >
          <div
            className="bg-white rounded-2xl border border-neutral-200 shadow-2xl w-full max-w-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-100">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-neutral-900 truncate">{previewArt.name}</h3>
                <div className="text-xs text-neutral-500 tabular-nums">
                  {previewArt.filename} · {previewArt.width}×{previewArt.height}px · {formatBytes(previewArt.sizeBytes)}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close artwork preview"
                onClick={() => setPreviewArt(null)}
                className="p-1.5 text-neutral-400 hover:text-neutral-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-neutral-100 p-6 flex items-center justify-center max-h-[60vh]">
              <img
                src={previewArt.dataUrl}
                alt={previewArt.name}
                referrerPolicy="no-referrer"
                className="max-h-[50vh] w-auto object-contain rounded-lg border border-neutral-200 bg-white"
              />
            </div>
            <div className="px-5 py-3.5 border-t border-neutral-100 flex items-center justify-between">
              <span className="text-xs text-neutral-500">
                {previewArt.category} {previewArt.tags.length > 0 ? `· ${previewArt.tags.join(', ')}` : ''}
              </span>
              <button
                type="button"
                onClick={() => {
                  onSendToStudio(previewArt);
                  setPreviewArt(null);
                }}
                className="px-4 py-2 text-xs font-medium bg-neutral-900 text-white rounded-lg hover:bg-neutral-800"
              >
                Attach to Studio Composer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
