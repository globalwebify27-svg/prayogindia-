"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";

import {
  FolderTree,
  ChevronRight,
  ChevronDown,
  Plus,
  Edit3,
  Trash2,
  Search,
  Tag,
  CheckCircle2,
  X,
  Save,
  FolderOpen,
  Folder,
  Settings,
  Layers,
  Upload,
  Loader2,
} from "lucide-react";
import {
  CATEGORIES_HIERARCHY,
  CategoryNode,
  flattenCategories,
} from "@/data/categoriesHierarchy";

// ── Colour helper for level badges ──
function createTempCategoryId(): string {
  return `cat-${Date.now()}`;
}

const LEVEL_STYLES: Record<number, string> = {
  0: "bg-[#00AEEF]/10 text-[#00AEEF] border border-[#00AEEF]/20",
  1: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  2: "bg-purple-50 text-purple-700 border border-purple-200",
  3: "bg-amber-50 text-amber-700 border border-amber-200",
};

const LEVEL_LABELS = ["Category", "Subcategory", "Sub-Sub", "Level 4"];
const CHILD_ACTION_LABELS = ["Subcategory", "Sub-Sub", "Level 4"];

// ── A single row in the category tree ──
function CategoryRow({
  node,
  depth,
  expanded,
  onToggle,
  onEdit,
  onDelete,
  onAddChild,
}: {
  node: CategoryNode;
  depth: number;
  expanded: boolean;
  onToggle: () => void;
  onEdit: (node: CategoryNode) => void;
  onDelete: (id: string) => void;
  onAddChild: (node: CategoryNode) => void;
}) {
  const hasChildren = (node.children?.length ?? 0) > 0;

  return (
    <div
      style={{ paddingLeft: `${depth * 20}px` }}
      className="flex items-center gap-2 py-2.5 px-3 hover:bg-slate-50 rounded-xl transition-colors group"
    >
      {/* Expand / Collapse */}
      <button
        onClick={onToggle}
        className={`w-5 h-5 shrink-0 flex items-center justify-center rounded cursor-pointer ${
          hasChildren
            ? "text-slate-500 hover:text-slate-900"
            : "text-transparent"
        }`}
      >
        {hasChildren ? (
          expanded ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronRight className="w-4 h-4" />
          )
        ) : null}
      </button>

      {/* Folder Icon */}
      <span
        onClick={hasChildren ? onToggle : undefined}
        className={`text-slate-400 shrink-0 ${hasChildren ? "cursor-pointer" : ""}`}
      >
        {hasChildren ? (
          expanded ? (
            <FolderOpen className="w-4 h-4 text-amber-500" />
          ) : (
            <Folder className="w-4 h-4 text-amber-400" />
          )
        ) : (
          <Tag className="w-3.5 h-3.5 text-slate-300" />
        )}
      </span>

      {/* Category Name */}
      <div
        onClick={hasChildren ? onToggle : undefined}
        className={`flex-1 min-w-0 ${hasChildren ? "cursor-pointer" : ""}`}
      >
        <span className="text-xs font-bold text-slate-900 truncate block hover:text-[#00AEEF] transition-colors">
          {node.name}
        </span>
        <span className="text-[9px] font-mono text-slate-400 truncate block">
          /{node.slug}
        </span>
      </div>

      {/* Meta */}
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-[9px] text-slate-400 font-medium hidden sm:block">
          {(node.productCount ?? 0).toLocaleString()} products
        </span>
        <span
          className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md ${
            LEVEL_STYLES[node.level] || "bg-slate-100 text-slate-600 border border-slate-200"
          }`}
        >
          {LEVEL_LABELS[node.level] || `Level ${node.level + 1}`}
        </span>

        {/* Actions */}
        {node.level < 3 && (
          <button
            type="button"
            onClick={() => onAddChild(node)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 cursor-pointer transition-colors"
            title={`Add ${CHILD_ACTION_LABELS[node.level] || "child category"} under ${node.name}`}
          >
            <Plus className="w-3 h-3" />
            <span className="hidden sm:inline">
              {CHILD_ACTION_LABELS[node.level] || "Child"}
            </span>
          </button>
        )}
        <button
          onClick={() => onEdit(node)}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          title="Edit Category"
        >
          <Edit3 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => onDelete(node.id)}
          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
          title="Delete Category"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

// ── Recursive tree renderer ──
function CategoryTree({
  nodes,
  depth = 0,
  expandedIds,
  onToggle,
  onEdit,
  onDelete,
  onAddChild,
}: {
  nodes: CategoryNode[];
  depth?: number;
  expandedIds: Set<string>;
  onToggle: (id: string) => void;
  onEdit: (node: CategoryNode) => void;
  onDelete: (id: string) => void;
  onAddChild: (node: CategoryNode) => void;
}) {
  return (
    <>
      {nodes.map((node) => (
        <React.Fragment key={node.id}>
          <CategoryRow
            node={node}
            depth={depth}
            expanded={expandedIds.has(node.id)}
            onToggle={() => onToggle(node.id)}
            onEdit={onEdit}
            onDelete={onDelete}
            onAddChild={onAddChild}
          />
          {expandedIds.has(node.id) &&
            node.children &&
            node.children.length > 0 && (
              <CategoryTree
                nodes={node.children}
                depth={depth + 1}
                expandedIds={expandedIds}
                onToggle={onToggle}
                onEdit={onEdit}
                onDelete={onDelete}
                onAddChild={onAddChild}
              />
            )}
        </React.Fragment>
      ))}
    </>
  );
}

// ── Main Admin Categories Page ──
export default function AdminCategoriesPage() {
  const [categories, setCategories] =
    useState<CategoryNode[]>(CATEGORIES_HIERARCHY);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    new Set(["arduino", "robotics", "drones"]),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [editingNode, setEditingNode] = useState<CategoryNode | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");

  // Try to load from real API on mount
  useEffect(() => {
    fetch("/api/admin/categories")
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.data?.length) {
          // Transform DB Category nodes to CategoryNode shape
          interface ApiCategoryNode {
            id: string;
            name: string;
            slug: string;
            parentId?: string | null;
            description?: string | null;
            image?: string | null;
            _count?: { products?: number };
            children?: ApiCategoryNode[];
          }
          const transform = (
            cats: ApiCategoryNode[],
            level: number = 0,
          ): CategoryNode[] =>
            cats.map((c) => ({
              id: c.id,
              name: c.name,
              slug: c.slug,
              parentId: c.parentId || null,
              level,
              description: c.description || "",
              seoTitle: `${c.name} | Prayog India`,
              seoDescription: "",
              bannerUrl: c.image || "",
              iconName: "Tag",
              productCount: c._count?.products || 0,
              sortOrder: 0,
              children: c.children?.length
                ? transform(c.children, level + 1)
                : undefined,
            }));
          const transformed = transform(data.data);
          setCategories(transformed);
          setExpandedIds(new Set(transformed.slice(0, 5).map((c) => c.id)));
        }
      })
      .catch(() => {}); // Keep mock data as fallback
  }, []);

  // Create form state
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newSeoTitle, setNewSeoTitle] = useState("");
  const [newSeoDesc, setNewSeoDesc] = useState("");
  const [newBannerUrl, setNewBannerUrl] = useState("");
  const [uploadingCatImage, setUploadingCatImage] = useState(false);
  const [uploadCatSavings, setUploadCatSavings] = useState<string | null>(null);
  const [uploadCatError, setUploadCatError] = useState<string | null>(null);

  const handleUploadCategoryImage = async (file: File | undefined) => {
    if (!file) return;
    setUploadingCatImage(true);
    setUploadCatError(null);
    setUploadCatSavings(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "categories");
      fd.append("format", "webp");

      const res = await fetch("/api/admin/upload", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      const uploaded = Array.isArray(json?.data) ? json.data[0] : null;
      if (!res.ok || !json?.success || !uploaded?.url) {
        setUploadCatError(json?.message || "Failed to upload image.");
        return;
      }
      setNewBannerUrl(String(uploaded.url));
      const kb = Math.max(1, Math.round((Number(uploaded.bytes) || 0) / 1024));
      const savedPct = Number(uploaded.savingsPercentage) || 0;
      setUploadCatSavings(
        savedPct > 0
          ? `Compressed to WebP (${kb} KB · ${savedPct}% smaller)`
          : `Uploaded as WebP (${kb} KB)`,
      );
    } catch {
      setUploadCatError("Network error uploading image.");
    } finally {
      setUploadingCatImage(false);
    }
  };
  const [newParentId, setNewParentId] = useState<string>("");
  const [newProductCount, setNewProductCount] = useState("0");

  const allFlat = flattenCategories(categories);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDelete = async (id: string) => {
    if (
      !confirm(
        "Delete this category and all its subcategories? Products will remain but lose their category mapping.",
      )
    )
      return;

    // Try real API first
    try {
      const res = await fetch("/api/admin/categories", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (!data.success) {
        alert(data.message || "Cannot delete category");
        return;
      }
    } catch {} // If API fails, still update local state

    const remove = (nodes: CategoryNode[]): CategoryNode[] =>
      nodes
        .filter((n) => n.id !== id)
        .map((n) => ({
          ...n,
          children: n.children ? remove(n.children) : undefined,
        }));
    setCategories(remove(categories));
    showSuccess("Category deleted successfully.");
  };

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(""), 3500);
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const level = newParentId
      ? allFlat.find((n) => n.id === newParentId)?.level === 0
        ? 1
        : 2
      : 0;

    const rawSlug =
      newSlug.trim() ||
      newName
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/[^a-z0-9-]/g, "");
    const slug = rawSlug.replace(/^\/+|\/+$/g, "");
    const parentNode = newParentId ? allFlat.find((n) => n.id === newParentId) : undefined;

    // Try real API
    let newId = createTempCategoryId();
    try {
      const res = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          slug,
          description: newDescription.trim(),
          image: newBannerUrl.trim(),
          parentId: newParentId || null,
          parentName: parentNode?.name || null,
          parentSlug: parentNode?.slug?.replace(/^\/+|\/+$/g, "") || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.message || "Failed to save category.");
        return;
      }
      if (data.data?.id) newId = data.data.id;
    } catch {
      alert("Network error while saving category.");
      return;
    }

    const newCat: CategoryNode = {
      id: newId,
      name: newName.trim(),
      slug,
      parentId: newParentId || null,
      level: level as 0 | 1 | 2,
      description: newDescription.trim(),
      seoTitle: newSeoTitle.trim() || `${newName.trim()} | Prayog India`,
      seoDescription: newSeoDesc.trim(),
      bannerUrl: newBannerUrl.trim(),
      iconName: "Tag",
      productCount: parseInt(newProductCount) || 0,
      sortOrder: 99,
    };

    if (!newParentId) {
      setCategories((prev) => [...prev, newCat]);
    } else {
      const addToParent = (nodes: CategoryNode[]): CategoryNode[] =>
        nodes.map((n) =>
          n.id === newParentId
            ? { ...n, children: [...(n.children ?? []), newCat] }
            : {
                ...n,
                children: n.children ? addToParent(n.children) : undefined,
              },
        );
      setCategories(addToParent(categories));
      setExpandedIds((prev) => new Set([...prev, newParentId]));
    }

    setIsCreateOpen(false);
    setNewName("");
    setNewSlug("");
    setNewDescription("");
    setNewSeoTitle("");
    setNewSeoDesc("");
    setNewBannerUrl("");
    setNewParentId("");
    setNewProductCount("0");
    showSuccess(`Category "${newCat.name}" created successfully!`);
  };

  const handleSaveEdit = () => {
    if (!editingNode) return;
    const update = (nodes: CategoryNode[]): CategoryNode[] =>
      nodes.map((n) =>
        n.id === editingNode.id
          ? editingNode
          : { ...n, children: n.children ? update(n.children) : undefined },
      );
    setCategories(update(categories));
    setEditingNode(null);
    showSuccess("Category updated successfully!");
  };

  // Stats
  const totalCats = allFlat.length;
  const parentCats = allFlat.filter((n) => n.level === 0).length;
  const subCats = allFlat.filter((n) => n.level === 1).length;
  const totalProducts = allFlat.reduce(
    (acc, n) => acc + (n.level === 0 ? (n.productCount ?? 0) : 0),
    0,
  );

  return (
    <div className="space-y-5 animate-in fade-in duration-300 max-w-7xl mx-auto">
      {/* ── Minimalist Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Categories
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Organize parent categories, subcategories, and SEO slugs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/category-showcase"
            className="bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold px-3.5 py-2 rounded-xl flex items-center gap-1.5 border border-slate-200 hover:border-slate-300 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Layers className="w-3.5 h-3.5 text-slate-500" /> Homepage Showcase
          </Link>
          <button
            onClick={() => {
              setNewParentId("");
              setIsCreateOpen(true);
            }}
            className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-xs active:scale-95 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> New Category
          </button>
        </div>
      </div>

      {/* Success Alert */}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold p-3.5 rounded-xl flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          {successMsg}
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            Total Categories <FolderTree className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{totalCats}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            Parent Domains <Layers className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{parentCats}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            Subcategories <FolderOpen className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{subCats}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            Mapped Products <Settings className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {totalProducts.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Main Category Tree Panel */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between p-4 border-b border-slate-100 gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search categories by name or slug..."
              className="w-full text-xs pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-slate-400 focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setExpandedIds(new Set(allFlat.map((n) => n.id)))}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer px-2.5 py-1.5 rounded-lg hover:bg-slate-100"
            >
              Expand All
            </button>
            <button
              onClick={() => setExpandedIds(new Set())}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer px-2.5 py-1.5 rounded-lg hover:bg-slate-100"
            >
              Collapse All
            </button>
          </div>
        </div>

        {/* Tree */}
        <div className="p-2 max-h-[600px] overflow-y-auto">
          <CategoryTree
            nodes={categories}
            expandedIds={expandedIds}
            onToggle={toggleExpand}
            onEdit={setEditingNode}
            onDelete={handleDelete}
            onAddChild={(parentNode) => {
              setNewParentId(parentNode.id);
              setIsCreateOpen(true);
            }}
          />
        </div>
      </div>

      {/* ── Edit Category Modal ── */}
      {editingNode && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl shadow-2xl overflow-hidden my-6 flex flex-col max-h-[90vh]">
            {/* Clean White Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-white shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-slate-900 truncate">
                    Edit Category
                  </h3>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      LEVEL_STYLES[editingNode.level] ||
                      "bg-slate-100 text-slate-600 border border-slate-200"
                    }`}
                  >
                    {LEVEL_LABELS[editingNode.level] ||
                      `Level ${editingNode.level + 1}`}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 font-mono truncate">
                  /{editingNode.slug} · {editingNode.productCount} products
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingNode(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors shrink-0"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-5 overflow-y-auto text-xs flex-1">
              {/* General Details */}
              <div className="space-y-4">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  General Details
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      Category Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={editingNode.name}
                      onChange={(e) =>
                        setEditingNode({ ...editingNode, name: e.target.value })
                      }
                      className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 px-3 rounded-lg text-xs font-medium text-slate-900 focus:outline-none transition-colors"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      URL Slug
                    </label>
                    <div className="flex items-center">
                      <span className="h-9 inline-flex items-center bg-slate-50 border border-r-0 border-slate-200 px-2.5 rounded-l-lg text-slate-400 font-mono">
                        /
                      </span>
                      <input
                        type="text"
                        value={editingNode.slug}
                        onChange={(e) =>
                          setEditingNode({ ...editingNode, slug: e.target.value })
                        }
                        className="flex-1 h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 px-3 rounded-r-lg font-mono text-xs text-slate-900 focus:outline-none transition-colors"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Description
                  </label>
                  <textarea
                    value={editingNode.description}
                    onChange={(e) =>
                      setEditingNode({
                        ...editingNode,
                        description: e.target.value,
                      })
                    }
                    rows={2}
                    placeholder="Short overview shown on the category storefront page..."
                    className="w-full bg-white border border-slate-200 hover:border-slate-300 focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 px-3 py-2 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors resize-none"
                  />
                </div>
              </div>

              {/* Media & Inventory */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 border-t border-slate-100">
                <div className="sm:col-span-2 space-y-1.5 pt-3">
                  <label className="block text-xs font-medium text-slate-700">
                    Banner Image URL
                  </label>
                  <input
                    type="url"
                    value={editingNode.bannerUrl}
                    onChange={(e) =>
                      setEditingNode({
                        ...editingNode,
                        bannerUrl: e.target.value,
                      })
                    }
                    placeholder="https://images.unsplash.com/..."
                    className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 px-3 rounded-lg font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors"
                  />
                </div>
                <div className="space-y-1.5 pt-3">
                  <label className="block text-xs font-medium text-slate-700">
                    Mapped Products
                  </label>
                  <input
                    type="number"
                    value={editingNode.productCount}
                    onChange={(e) =>
                      setEditingNode({
                        ...editingNode,
                        productCount: parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 px-3 rounded-lg font-mono text-xs font-semibold text-slate-900 focus:outline-none transition-colors tabular-nums"
                  />
                </div>
              </div>
              {editingNode.bannerUrl && (
                <div className="h-24 rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                  <Image
                    src={editingNode.bannerUrl}
                    alt="Category banner preview"
                    width={600}
                    height={160}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              {/* SEO Metadata */}
              <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-4 space-y-3">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Search Engine Optimization (SEO)
                </h4>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    SEO Title
                  </label>
                  <input
                    type="text"
                    value={editingNode.seoTitle}
                    onChange={(e) =>
                      setEditingNode({ ...editingNode, seoTitle: e.target.value })
                    }
                    className="w-full h-9 bg-white border border-slate-200 hover:border-slate-300 focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 px-3 rounded-lg text-xs text-slate-900 focus:outline-none transition-colors"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    SEO Meta Description
                  </label>
                  <textarea
                    value={editingNode.seoDescription}
                    onChange={(e) =>
                      setEditingNode({
                        ...editingNode,
                        seoDescription: e.target.value,
                      })
                    }
                    rows={2}
                    placeholder="Concise summary for search engines (recommended 140–160 characters)..."
                    className="w-full bg-white border border-slate-200 hover:border-slate-300 focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 px-3 py-2 rounded-lg text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors resize-none"
                  />
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setEditingNode(null)}
                className="h-9 px-4 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="h-9 px-5 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Changes</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Create Category / Subcategory Modal ── */}
      {isCreateOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg shadow-xl overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {newParentId ? "Add Subcategory" : "Create New Category"}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {newParentId
                    ? `Under "${allFlat.find((n) => n.id === newParentId)?.name || "Parent Category"}"`
                    : "Add a top-level parent category or switch to Subcategory"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleCreateCategory}
              className="p-6 space-y-4 text-xs"
            >
              {/* Quick Mode Toggle: Parent Category vs Subcategory */}
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setNewParentId("")}
                  className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    !newParentId
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Parent Category
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!newParentId) {
                      const firstParent = allFlat.find((n) => n.level === 0);
                      if (firstParent) setNewParentId(firstParent.id);
                    }
                  }}
                  className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    newParentId
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Subcategory
                </button>
              </div>

              {newParentId && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Parent Category
                  </label>
                  <select
                    value={newParentId}
                    onChange={(e) => setNewParentId(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium text-slate-900"
                  >
                    {allFlat
                      .filter((n) => n.level < 2)
                      .map((n) => (
                        <option key={n.id} value={n.id}>
                          {"  ".repeat(n.level)}
                          {n.name} [{LEVEL_LABELS[n.level]}]
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {newParentId ? "Subcategory Name *" : "Category Name *"}
                  </label>
                  <input
                    required
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={newParentId ? "e.g. LiPo Batteries" : "e.g. Sensors & IoT"}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-slate-400"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    URL Slug
                  </label>
                  <input
                    type="text"
                    value={newSlug}
                    onChange={(e) => setNewSlug(e.target.value)}
                    placeholder="auto-generated"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-slate-400"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Description (optional)
                </label>
                <textarea
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  rows={2}
                  placeholder="Short description for browse page..."
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl text-slate-900 focus:bg-white focus:outline-none focus:border-slate-400"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-slate-700">
                    Category Image (optional)
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2563EB] text-[11px] font-semibold cursor-pointer transition-colors">
                    {uploadingCatImage ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Compressing...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-3 h-3" />
                        <span>Upload PNG / JPG</span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
                      disabled={uploadingCatImage}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        void handleUploadCategoryImage(file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
                <div className="flex items-center gap-2.5">
                  {newBannerUrl.trim() ? (
                    <div className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={newBannerUrl.trim()}
                        alt="Category preview"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : null}
                  <input
                    type="text"
                    value={newBannerUrl}
                    onChange={(e) => {
                      setNewBannerUrl(e.target.value);
                      setUploadCatSavings(null);
                    }}
                    placeholder="Upload image or paste URL (shown on storefront)"
                    className="flex-1 bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-slate-400"
                  />
                </div>
                {uploadCatSavings && (
                  <p className="text-[11px] font-medium text-emerald-600 mt-1">
                    {uploadCatSavings}
                  </p>
                )}
                {uploadCatError && (
                  <p className="text-[11px] font-medium text-rose-600 mt-1">
                    {uploadCatError}
                  </p>
                )}
              </div>

              <details className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <summary className="cursor-pointer font-semibold text-slate-600 select-none">
                  Advanced SEO &amp; Count (optional)
                </summary>
                <div className="mt-3 space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      SEO Title
                    </label>
                    <input
                      type="text"
                      value={newSeoTitle}
                      onChange={(e) => setNewSeoTitle(e.target.value)}
                      placeholder="Category Name | Prayog India"
                      className="w-full bg-white border border-slate-200 p-2 rounded-lg text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Initial Product Count
                    </label>
                    <input
                      type="number"
                      value={newProductCount}
                      onChange={(e) => setNewProductCount(e.target.value)}
                      className="w-full bg-white border border-slate-200 p-2 rounded-lg font-mono text-slate-900"
                    />
                  </div>
                </div>
              </details>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 rounded-xl font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-slate-900 hover:bg-slate-800 text-white px-5 py-2 rounded-xl font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{newParentId ? "Add Subcategory" : "Create Category"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
