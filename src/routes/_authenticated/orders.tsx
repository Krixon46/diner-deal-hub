import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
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
import { supabase } from "@/integrations/supabase/client";
import {
  meQueryOptions,
  menuItemsQueryOptions,
  nextStatus,
  ordersQueryOptions,
  tablesQueryOptions,
  type OrderStatus,
  type OrderType,
} from "@/lib/api";
import { TAX_RATE, currency, dateTime, titleize } from "@/lib/format";

const STATUS_FILTERS: (OrderStatus | "all" | "open")[] = [
  "open",
  "all",
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "served",
  "cancelled",
];

const ORDER_TYPES: OrderType[] = ["dine_in", "takeaway", "delivery"];

export const Route = createFileRoute("/_authenticated/orders")({
  head: () => ({
    meta: [
      { title: "Orders | Saffron POS" },
      {
        name: "description",
        content:
          "Create dine-in, takeaway and delivery orders and move them from pending through to served.",
      },
      { property: "og:title", content: "Orders | Saffron POS" },
      {
        property: "og:description",
        content: "Live order queue with status tracking for the whole restaurant team.",
      },
    ],
  }),
  component: OrdersPage,
});

type Cart = Record<string, number>;

function OrdersPage() {
  const queryClient = useQueryClient();
  const { data: me } = useQuery(meQueryOptions());
  const orders = useQuery(ordersQueryOptions());
  const menuItems = useQuery(menuItemsQueryOptions());
  const tables = useQuery(tablesQueryOptions());

  const [filter, setFilter] = useState<(typeof STATUS_FILTERS)[number]>("open");
  const [open, setOpen] = useState(false);
  const [orderType, setOrderType] = useState<OrderType>("dine_in");
  const [tableId, setTableId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [cart, setCart] = useState<Cart>({});

  const availableItems = (menuItems.data ?? []).filter((item) => item.is_available);

  const lines = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, qty]) => {
          const item = availableItems.find((candidate) => candidate.id === id);
          if (!item || qty <= 0) return null;
          return { item, qty, lineTotal: Number(item.price) * qty };
        })
        .filter((line): line is NonNullable<typeof line> => line !== null),
    [cart, availableItems],
  );

  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const tax = Math.round(subtotal * TAX_RATE * 100) / 100;
  const total = subtotal + tax;

  const visibleOrders = (orders.data ?? []).filter((order) => {
    if (filter === "all") return true;
    if (filter === "open") return !["served", "cancelled"].includes(order.status);
    return order.status === filter;
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["orders"] });
    queryClient.invalidateQueries({ queryKey: ["restaurant_tables"] });
  };

  const createOrder = useMutation({
    mutationFn: async () => {
      if (!me) throw new Error("Not signed in");
      if (lines.length === 0) throw new Error("Add at least one dish");

      const { data: order, error } = await supabase
        .from("orders")
        .insert({
          order_type: orderType,
          table_id: orderType === "dine_in" ? tableId || null : null,
          customer_name: customerName.trim() || null,
          customer_phone: customerPhone.trim() || null,
          subtotal,
          tax,
          total,
          created_by: me.id,
        })
        .select("id")
        .single();
      if (error || !order) throw new Error(error?.message ?? "Could not create order");

      const itemsPayload = lines.map((line) => ({
        order_id: order.id,
        menu_item_id: line.item.id,
        item_name: line.item.name,
        unit_price: Number(line.item.price),
        quantity: line.qty,
        line_total: line.lineTotal,
      }));
      const itemsRes = await supabase.from("order_items").insert(itemsPayload);
      if (itemsRes.error) throw new Error(itemsRes.error.message);

      if (orderType === "dine_in" && tableId) {
        await supabase.from("restaurant_tables").update({ status: "occupied" }).eq("id", tableId);
      }
    },
    onSuccess: () => {
      toast.success("Order created");
      setOpen(false);
      setCart({});
      setCustomerName("");
      setCustomerPhone("");
      setTableId("");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const changeStatus = useMutation({
    mutationFn: async ({
      id,
      status,
      freeTableId,
    }: {
      id: string;
      status: OrderStatus;
      freeTableId?: string | null;
    }) => {
      const { error } = await supabase.from("orders").update({ status }).eq("id", id);
      if (error) throw new Error(error.message);
      if ((status === "served" || status === "cancelled") && freeTableId) {
        await supabase
          .from("restaurant_tables")
          .update({ status: "cleaning" })
          .eq("id", freeTableId);
      }
    },
    onSuccess: invalidate,
    onError: (error: Error) => toast.error(error.message),
  });

  const addToCart = (id: string, delta: number) =>
    setCart((prev) => {
      const next = { ...prev, [id]: Math.max(0, (prev[id] ?? 0) + delta) };
      if (next[id] === 0) delete next[id];
      return next;
    });

  return (
    <>
      <PageHeader
        title="Orders"
        description="Dine-in, takeaway and delivery orders, from pending to served."
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> New order
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {STATUS_FILTERS.map((value) => (
          <button
            key={value}
            onClick={() => setFilter(value)}
            className={
              filter === value
                ? "rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground"
                : "rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
            }
          >
            {value === "open" ? "Open" : value === "all" ? "All" : titleize(value)}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {visibleOrders.map((order) => {
          const next = nextStatus(order.status);
          return (
            <article key={order.id} className="rounded-xl border border-border bg-card p-5">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono font-semibold text-card-foreground">
                  {order.order_number}
                </span>
                <StatusBadge value={order.order_type} />
                <StatusBadge value={order.status} />
                <span className="text-sm text-muted-foreground">
                  {order.restaurant_tables?.table_number ??
                    order.customer_name ??
                    "Walk-in"}
                </span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {dateTime(order.created_at)}
                </span>
              </div>

              <ul className="mt-3 space-y-1 text-sm">
                {order.order_items.map((line) => (
                  <li key={line.id} className="flex justify-between gap-3">
                    <span className="text-muted-foreground">
                      {line.quantity} × {line.item_name}
                    </span>
                    <span className="font-mono tabular-nums">{currency(line.line_total)}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
                <span className="text-xs text-muted-foreground">
                  Subtotal {currency(order.subtotal)} · Tax {currency(order.tax)}
                </span>
                <span className="font-mono text-base font-semibold text-card-foreground tabular-nums">
                  {currency(order.total)}
                </span>
                <div className="ml-auto flex flex-wrap gap-2">
                  {next ? (
                    <Button
                      size="sm"
                      onClick={() =>
                        changeStatus.mutate({
                          id: order.id,
                          status: next,
                          freeTableId: order.table_id,
                        })
                      }
                    >
                      Mark {titleize(next)}
                    </Button>
                  ) : null}
                  {!["served", "cancelled"].includes(order.status) ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        changeStatus.mutate({
                          id: order.id,
                          status: "cancelled",
                          freeTableId: order.table_id,
                        })
                      }
                    >
                      Cancel
                    </Button>
                  ) : null}
                </div>
              </div>
            </article>
          );
        })}

        {visibleOrders.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
            No orders in this view.
          </p>
        ) : null}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>New order</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Order type</Label>
                <Select
                  value={orderType}
                  onValueChange={(value) => setOrderType(value as OrderType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ORDER_TYPES.map((type) => (
                      <SelectItem key={type} value={type}>
                        {titleize(type)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {orderType === "dine_in" ? (
                <div className="space-y-1.5">
                  <Label>Table</Label>
                  <Select value={tableId} onValueChange={setTableId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Choose a table" />
                    </SelectTrigger>
                    <SelectContent>
                      {(tables.data ?? []).map((table) => (
                        <SelectItem key={table.id} value={table.id}>
                          {table.table_number} · {table.capacity} seats · {table.status}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="phone">Customer phone</Label>
                  <Input
                    id="phone"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="98765 43210"
                  />
                </div>
              )}

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="customer">Customer name (optional)</Label>
                <Input
                  id="customer"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Walk-in"
                />
              </div>
            </div>

            <div className="rounded-lg border border-border">
              <p className="border-b border-border px-4 py-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Menu
              </p>
              <div className="max-h-64 divide-y divide-border overflow-y-auto">
                {availableItems.map((item) => (
                  <div key={item.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-card-foreground">{item.name}</p>
                      <p className="text-xs text-muted-foreground">{currency(item.price)}</p>
                    </div>
                    <div className="ml-auto flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        aria-label={`Remove one ${item.name}`}
                        onClick={() => addToCart(item.id, -1)}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </Button>
                      <span className="w-6 text-center font-mono tabular-nums">
                        {cart[item.id] ?? 0}
                      </span>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        aria-label={`Add one ${item.name}`}
                        onClick={() => addToCart(item.id, 1)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg bg-muted/60 p-4 text-sm">
              {lines.length === 0 ? (
                <p className="text-muted-foreground">No dishes selected yet.</p>
              ) : (
                <ul className="space-y-1">
                  {lines.map((line) => (
                    <li key={line.item.id} className="flex items-center justify-between gap-3">
                      <span>
                        {line.qty} × {line.item.name}
                      </span>
                      <span className="flex items-center gap-2 font-mono tabular-nums">
                        {currency(line.lineTotal)}
                        <button
                          onClick={() => addToCart(line.item.id, -line.qty)}
                          aria-label={`Clear ${line.item.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 space-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
                <p className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{currency(subtotal)}</span>
                </p>
                <p className="flex justify-between">
                  <span>Tax (5%)</span>
                  <span className="font-mono tabular-nums">{currency(tax)}</span>
                </p>
                <p className="flex justify-between text-base font-semibold text-foreground">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">{currency(total)}</span>
                </p>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              onClick={() => createOrder.mutate()}
              disabled={
                lines.length === 0 ||
                createOrder.isPending ||
                (orderType === "dine_in" && !tableId)
              }
            >
              Place order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
