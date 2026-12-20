"use client";

import React, { useState, useEffect } from "react";
import { Save, FolderOpen, Trash2, X, ChevronDown, ChevronUp } from "lucide-react";
import { useSavedFilters, FilterPreset } from "@/hooks/useScreenerUtils";

interface Props {
  scanner:       string;
  currentFilters: Record<string, any>;
  onLoad:        (filters: Record<string, any>) => void;
}

export default function SavedFiltersPanel({ scanner, currentFilters, onLoad }: Props) {
  const { getAll, savePreset, deletePreset } = useSavedFilters(scanner);
  const [presets, setPresets]     = useState<FilterPreset[]>([]);
  const [open, setOpen]           = useState(false);
  const [newName, setNewName]     = useState("");
  const [saving, setSaving]       = useState(false);
  const [savedMsg, setSavedMsg]   = useState(false);

  useEffect(() => {
    if (open) setPresets(getAll());
  }, [open]);

  const handleSave = () => {
    if (!newName.trim()) return;
    setSaving(true);
    savePreset(newName.trim(), currentFilters);
    setPresets(getAll());
    setNewName("");
    setSaving(false);
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 2000);
  };

  const handleLoad = (preset: FilterPreset) => {
    onLoad(preset.filters);
    setOpen(false);
  };

  const handleDelete = (name: string, e: React.MouseEvent) => {
    e.stopPropagation();
    deletePreset(name);
    setPresets(getAll());
  };

  const hasFilters = Object.values(currentFilters).some(
    (v) => v !== "" && v !== null && v !== undefined && v !== false
  );

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1.5 text-xs border px-3 py-1.5 rounded-lg transition-all ${
          open
            ? "bg-neutral-700 border-neutral-500 text-foreground"
            : "border-neutral-700 text-neutral-400 hover:border-neutral-500 hover:text-foreground"
        }`}
        title="Saved Presets (S)"
      >
        <FolderOpen size={11} />
        <span>Presets</span>
        {presets.length > 0 && (
          <span className="bg-primary text-primary-foreground text-[11px] px-1.5 py-0.5 rounded-md">{presets.length}</span>
        )}
        {open ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
      </button>

      {open && (
        <div className="absolute top-full mt-2 right-0 w-72 bg-neutral-900 border border-neutral-700 rounded-xl shadow-2xl z-40 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-neutral-300">Saved Filter Presets</h4>
            <button onClick={() => setOpen(false)} className="text-neutral-500 hover:text-foreground">
              <X size={12} />
            </button>
          </div>

          {/* Save current */}
          {hasFilters && (
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Preset name…"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSave()}
                className="flex-1 bg-neutral-800 border border-neutral-700 rounded-lg px-2 py-1.5 text-xs text-foreground placeholder-neutral-600 focus:outline-none focus:border-brand-500"
              />
              <button
                onClick={handleSave}
                disabled={!newName.trim() || saving}
                className="flex items-center gap-1 bg-primary hover:bg-primary/90 text-primary-foreground text-xs px-3 py-1.5 rounded-lg transition-all disabled:opacity-50"
              >
                <Save size={10} />
                {savedMsg ? "Saved!" : "Save"}
              </button>
            </div>
          )}

          {/* Preset list */}
          {presets.length === 0 ? (
            <p className="text-neutral-500 text-xs text-center py-4">
              No saved presets yet.{hasFilters ? " Apply filters above and save." : ""}
            </p>
          ) : (
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {presets.map((p) => (
                <div
                  key={p.name}
                  onClick={() => handleLoad(p)}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-neutral-800/50 hover:bg-neutral-800 cursor-pointer border border-transparent hover:border-neutral-700 transition-all group"
                >
                  <div>
                    <div className="text-xs font-medium text-foreground">{p.name}</div>
                    <div className="text-[11px] text-neutral-500">
                      {new Date(p.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <button
                    onClick={(e) => handleDelete(p.name, e)}
                    className="opacity-0 group-hover:opacity-100 text-neutral-500 hover:text-negative-400 transition-all"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
