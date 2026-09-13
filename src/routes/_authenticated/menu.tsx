import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ImagePlus, Minus, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import {
  categoriesQueryOptions,
  meQueryOptions,
  menuImageUrl,
  menuItemsQueryOptions,
  type MenuItem,
} from "@/lib/api";
import { currency } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/menu")({
  head: () => ({
    meta: [
      { title: "Menu Management | Saffron POS" },
      {
        name: "description",
        content:
          "Manage food categories, dish prices, descriptions, photos, stock levels and availability.",
      },
      { property: "og:title", content: "Menu Management | Saffron POS" },
      {
        property: "og:description",
        content: "Categories, prices, photos and availability for every dish on the menu.",
      },
    ],
  }),
  component: MenuPage,
});

type FormState = {
  id?: string;
  name: string;
  description: string;
  price: string;
  category_id: string;
  stock_qty: string;
  low_stock_threshold: string;
  is_available: boolean;
  image_url: string | null;
};

const EMPTY: FormState = {
  name: "",
  description: "",
  price: "",
  category_id: "",
  stock_qty: "0",
  low_stock_threshold: "5",
  is_available: true,
  image_url: null,
};

function ItemImage({ path, name }: { path: string | null; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    menuImageUrl(path).then((value) => {
      if (active) setUrl(value);
    });
    return () => {
      active = false;
    };
  }, [path]);

  if (!url) {
    return (
      <span className="flex h-11 w-11 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <ImagePlus className="h-4 w-4" />
      </span>
    );
  }
  return <img src={url} alt={name} className="h-11 w-11 rounded-md object-cover" loading="lazy" />;
}

function MenuPage() {
  const queryClient = useQueryClient();
  const { data: me } = useQuery(meQueryOptions());
  const categories = useQuery(categoriesQueryOptions());
  const items = useQuery(menuItemsQueryOptions());

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [uploading, setUploading] = useState(false);
  const [newCategory, setNewCategory] = useState("");

  const canEdit = Boolean(me?.isManager);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (items.data ?? []).filter((item) => {
      const matchesQuery = !query || item.name.toLowerCase().includes(query);
      const matchesCategory = categoryFilter === "all" || item.category_id === categoryFilter;
      return matchesQuery && matchesCategory;
    });
  }, [items.data, search, categoryFilter]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["menu_items"] });
    queryClient.invalidateQueries({ queryKey: ["menu_categories"] });
  };

  const saveItem = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        price: Number(form.price),
        category_id: form.category_id || null,
        stock_qty: Number(form.stock_qty),
        low_stock_threshold: Number(form.low_stock_threshold),
        is_available: form.is_available,
        image_url: form.image_url,
      };
      const { error } = form.id
        ? await supabase.from("menu_items").update(payload).eq("id", form.id)
        : await supabase.from("menu_items").insert(payload);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(form.id ? "Dish updated" : "Dish added");
      setOpen(false);
      setForm(EMPTY);
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const adjustStock = useMutation({
    mutationFn: async ({ id, delta }: { id: string; delta: number }) => {
      const currentItem = items.data?.find((i) => i.id === id);
      if (!currentItem) return;
      const newQty = Math.max(0, currentItem.stock_qty + delta);
      const { error } = await supabase
        .from("menu_items")
        .update({ stock_qty: newQty })
        .eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const removeItem = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("menu_items").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Dish removed");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggleAvailable = useMutation({
    mutationFn: async ({ id, value }: { id: string; value: boolean }) => {
      const { error } = await supabase
        .from("menu_items")
        .update({ is_available: value })
        .eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const addCategory = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("menu_categories").insert({
        name: newCategory.trim(),
        sort_order: (categories.data?.length ?? 0) + 1,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Category added");
      setNewCategory("");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      const path = `${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
      const { error } = await supabase.storage.from("menu-images").upload(path, file, {
        upsert: false,
        contentType: file.type,
      });
      if (error) throw new Error(error.message);
      setForm((prev) => ({ ...prev, image_url: path }));
      toast.success("Photo uploaded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  function openEditor(item?: MenuItem) {
    setForm(
      item
        ? {
            id: item.id,
            name: item.name,
            description: item.description ?? "",
            price: String(item.price),
            category_id: item.category_id ?? "",
            stock_qty: String(item.stock_qty),
            low_stock_threshold: String(item.low_stock_threshold),
            is_available: item.is_available,
            image_url: item.image_url,
          }
        : EMPTY,
    );
    setOpen(true);
  }

  return (
    <>
      <PageHeader
        title="Menu & Inventory"
        description="Categories, dish prices, photos, inline stock adjustments and availability."
        actions={
          canEdit ? (
            <Button
              onClick={() => openEditor()}
              className="bg-primary text-primary-foreground shadow"
            >
              <Plus className="mr-1.5 h-4 w-4" /> Add dish
            </Button>
          ) : null
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search dishes…"
          className="w-full sm:max-w-xs"
        />
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {(categories.data ?? []).map((category) => (
              <SelectItem key={category.id} value={category.id}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {canEdit ? (
          <div className="flex w-full gap-2 sm:w-auto">
            <Input
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="New category"
              className="sm:w-40"
            />
            <Button
              variant="outline"
              onClick={() => addCategory.mutate()}
              disabled={!newCategory.trim() || addCategory.isPending}
            >
              Add Category
            </Button>
          </div>
        ) : null}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/60 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">Dish</th>
                <th className="px-5 py-3 text-left font-semibold">Category</th>
                <th className="px-5 py-3 text-right font-semibold">Price</th>
                <th className="px-5 py-3 text-center font-semibold">Stock Quantity</th>
                <th className="px-5 py-3 text-left font-semibold">Available</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((item) => {
                const isLowStock = item.stock_qty <= item.low_stock_threshold;
                return (
                  <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <ItemImage path={item.image_url} name={item.name} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-card-foreground">{item.name}</p>
                            {isLowStock ? (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                <AlertTriangle className="h-3 w-3" /> Low Stock
                              </span>
                            ) : null}
                          </div>
                          <p className="truncate text-xs text-muted-foreground">
                            {item.description ?? "—"}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {item.menu_categories?.name ?? "Uncategorised"}
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-foreground">
                      {currency(item.price)}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-center gap-2">
                        {canEdit ? (
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-7 w-7"
                            title="Subtract 5"
                            onClick={() => adjustStock.mutate({ id: item.id, delta: -5 })}
                          >
                            <Minus className="h-3 w-3" />
                          </Button>
                        ) : null}

                        <span
                          className={`font-mono tabular-nums px-2 py-0.5 rounded text-center min-w-[3rem] font-bold ${
                            isLowStock
                              ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                              : "bg-muted/80 text-foreground"
                          }`}
                        >
                          {item.stock_qty}
                        </span>

                        {canEdit ? (
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-7 w-7"
                            title="Add 5"
                            onClick={() => adjustStock.mutate({ id: item.id, delta: 5 })}
                          >
                            <Plus className="h-3 w-3" />
                          </Button>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      {canEdit ? (
                        <Switch
                          checked={item.is_available}
                          onCheckedChange={(value) =>
                            toggleAvailable.mutate({ id: item.id, value })
                          }
                          aria-label={`Toggle availability for ${item.name}`}
                        />
                      ) : (
                        <StatusBadge value={item.is_available ? "available" : "cleaning"} />
                      )}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      {canEdit ? (
                        <>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Edit ${item.name}`}
                            onClick={() => openEditor(item)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${item.name}`}
                            onClick={() => removeItem.mutate(item.id)}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">
                    No dishes match this filter.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit dish" : "Add dish"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={2}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="price">Price</Label>
                <Input
                  id="price"
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select
                  value={form.category_id}
                  onValueChange={(value) => setForm({ ...form, category_id: value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose category" />
                  </SelectTrigger>
                  <SelectContent>
                    {(categories.data ?? []).map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="stock">Stock quantity</Label>
                <Input
                  id="stock"
                  type="number"
                  min={0}
                  value={form.stock_qty}
                  onChange={(e) => setForm({ ...form, stock_qty: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="threshold">Low-stock alert at</Label>
                <Input
                  id="threshold"
                  type="number"
                  min={0}
                  value={form.low_stock_threshold}
                  onChange={(e) => setForm({ ...form, low_stock_threshold: e.target.value })}
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
              <Label htmlFor="available">Available to order</Label>
              <Switch
                id="available"
                checked={form.is_available}
                onCheckedChange={(value) => setForm({ ...form, is_available: value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="photo">Photo</Label>
              <Input
                id="photo"
                type="file"
                accept="image/*"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUpload(file);
                }}
              />
              {form.image_url ? (
                <p className="text-xs text-muted-foreground">Photo attached.</p>
              ) : null}
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => saveItem.mutate()}
              disabled={!form.name.trim() || !form.price || saveItem.isPending}
            >
              {form.id ? "Save changes" : "Add dish"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
