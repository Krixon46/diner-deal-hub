import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CreditCard,
  DollarSign,
  Minus,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Search,
  Trash2,
  Wallet,
} from "lucide-react";
import { useMemo, useState, useEffect } from "react";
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
  processPayment,
  type OrderStatus,
  type OrderType,
  type OrderWithDetails,
  type PaymentMethod,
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
  const [searchQuery, setSearchQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [orderType, setOrderType] = useState<OrderType>("dine_in");
  const [tableId, setTableId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [cart, setCart] = useState<Cart>({});

  // Payment Checkout Modal State
  const [selectedOrderForPayment, setSelectedOrderForPayment] = useState<OrderWithDetails | null>(
    null,
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [tenderedAmount, setTenderedAmount] = useState<string>("");

  // Printable Receipt Modal State
  const [receiptOrder, setReceiptOrder] = useState<OrderWithDetails | null>(null);

  // Check URL query param for table_id on initial mount
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const preselectedTable = urlParams.get("table_id");
    if (preselectedTable) {
      setTableId(preselectedTable);
      setOrderType("dine_in");
      setOpen(true);
    }
  }, []);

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
    // 1. Status Filter
    let matchesStatus = true;
    if (filter === "open") matchesStatus = !["served", "cancelled"].includes(order.status);
    else if (filter !== "all") matchesStatus = order.status === filter;

    // 2. Search Query Filter
    const q = searchQuery.toLowerCase().trim();
    if (!q) return matchesStatus;

    const orderNumMatch = order.order_number.toLowerCase().includes(q);
    const customerMatch = (order.customer_name ?? "").toLowerCase().includes(q);
    const phoneMatch = (order.customer_phone ?? "").toLowerCase().includes(q);
    const tableMatch = (order.restaurant_tables?.table_number ?? "").toLowerCase().includes(q);

    return matchesStatus && (orderNumMatch || customerMatch || phoneMatch || tableMatch);
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["orders"] });
    queryClient.invalidateQueries({ queryKey: ["restaurant_tables"] });
    queryClient.invalidateQueries({ queryKey: ["payments"] });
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
      toast.success("Order created successfully");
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

  const submitPayment = useMutation({
    mutationFn: async () => {
      if (!selectedOrderForPayment) return;
      await processPayment(
        selectedOrderForPayment.id,
        paymentMethod,
        Number(selectedOrderForPayment.total),
      );

      // If this order was assigned to a table, free up the table to 'cleaning'
      if (selectedOrderForPayment.table_id) {
        await supabase
          .from("restaurant_tables")
          .update({ status: "cleaning" })
          .eq("id", selectedOrderForPayment.table_id);
      }
    },
    onSuccess: () => {
      toast.success(`Payment of ${currency(selectedOrderForPayment?.total ?? 0)} completed!`);
      const completedOrder = selectedOrderForPayment;
      setSelectedOrderForPayment(null);
      setTenderedAmount("");
      invalidate();
      if (completedOrder) {
        setReceiptOrder(completedOrder);
      }
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const addToCart = (id: string, delta: number) =>
    setCart((prev) => {
      const next = { ...prev, [id]: Math.max(0, (prev[id] ?? 0) + delta) };
      if (next[id] === 0) delete next[id];
      return next;
    });

  const changeDue = useMemo(() => {
    const numTendered = parseFloat(tenderedAmount) || 0;
    const orderTotal = Number(selectedOrderForPayment?.total ?? 0);
    return Math.max(0, numTendered - orderTotal);
  }, [tenderedAmount, selectedOrderForPayment]);

  return (
    <>
      <PageHeader
        title="Orders & POS Checkout"
        description="Dine-in, takeaway and delivery orders, status tracking, payments and receipts."
        actions={
          <Button
            onClick={() => setOpen(true)}
            className="bg-primary text-primary-foreground shadow"
          >
            <Plus className="mr-1.5 h-4 w-4" /> New order
          </Button>
        }
      />

      {/* Filter and Search Bar */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((value) => (
            <button
              key={value}
              onClick={() => setFilter(value)}
              className={
                filter === value
                  ? "rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-sm transition-all"
                  : "rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-all"
              }
            >
              {value === "open" ? "Open" : value === "all" ? "All" : titleize(value)}
            </button>
          ))}
        </div>

        <div className="relative min-w-[240px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search Order #, Name, Phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>
      </div>

      <div className="space-y-3">
        {visibleOrders.map((order) => {
          const next = nextStatus(order.status);
          const isPaid =
            order.payments &&
            order.payments.length > 0 &&
            order.payments.some((p) => p.status === "paid");
          return (
            <article
              key={order.id}
              className="rounded-xl border border-border bg-card p-5 shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-base font-bold text-card-foreground">
                  {order.order_number}
                </span>
                <StatusBadge value={order.order_type} />
                <StatusBadge value={order.status} />
                {isPaid ? (
                  <span className="rounded-md bg-emerald-500/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    PAID
                  </span>
                ) : null}
                <span className="text-sm font-medium text-muted-foreground">
                  {order.restaurant_tables?.table_number
                    ? `Table ${order.restaurant_tables.table_number}`
                    : (order.customer_name ?? "Walk-in")}
                  {order.customer_phone ? ` (${order.customer_phone})` : ""}
                </span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {dateTime(order.created_at)}
                </span>
              </div>

              <ul className="mt-3 space-y-1.5 text-sm">
                {order.order_items.map((line) => (
                  <li key={line.id} className="flex justify-between gap-3">
                    <span className="text-muted-foreground">
                      <strong className="text-foreground">{line.quantity}×</strong> {line.item_name}
                    </span>
                    <span className="font-mono tabular-nums text-foreground">
                      {currency(line.line_total)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
                <span className="text-xs text-muted-foreground">
                  Subtotal {currency(order.subtotal)} · Tax (5%) {currency(order.tax)}
                </span>
                <span className="font-mono text-lg font-bold text-card-foreground tabular-nums">
                  {currency(order.total)}
                </span>

                <div className="ml-auto flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setReceiptOrder(order)}>
                    <Printer className="mr-1.5 h-3.5 w-3.5" />
                    Receipt
                  </Button>

                  {!isPaid && order.status !== "cancelled" ? (
                    <Button
                      size="sm"
                      className="bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600"
                      onClick={() => {
                        setSelectedOrderForPayment(order);
                        setTenderedAmount(String(order.total));
                      }}
                    >
                      <DollarSign className="mr-1 h-3.5 w-3.5" />
                      Checkout & Pay
                    </Button>
                  ) : null}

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
                      variant="ghost"
                      className="text-destructive hover:bg-destructive/10"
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
            No orders matching filter.
          </p>
        ) : null}
      </div>

      {/* New Order Dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>New POS Order</DialogTitle>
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
                  placeholder="Walk-in Customer"
                />
              </div>
            </div>

            <div className="rounded-lg border border-border">
              <p className="border-b border-border px-4 py-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Select Dishes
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
                      <span className="w-6 text-center font-mono tabular-nums font-semibold">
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
                lines.length === 0 || createOrder.isPending || (orderType === "dine_in" && !tableId)
              }
              className="bg-primary text-primary-foreground"
            >
              Place order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Payment Checkout Modal */}
      <Dialog
        open={Boolean(selectedOrderForPayment)}
        onOpenChange={(v) => {
          if (!v) setSelectedOrderForPayment(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-primary" />
              Checkout Order {selectedOrderForPayment?.order_number}
            </DialogTitle>
          </DialogHeader>

          {selectedOrderForPayment ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-border bg-muted/40 p-4">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Order Amount</span>
                  <span className="font-mono font-medium">
                    {currency(selectedOrderForPayment.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-sm mt-1">
                  <span className="text-muted-foreground">GST (5%)</span>
                  <span className="font-mono font-medium">
                    {currency(selectedOrderForPayment.tax)}
                  </span>
                </div>
                <div className="flex justify-between text-lg font-bold mt-2 border-t border-border pt-2">
                  <span>Total Payable</span>
                  <span className="font-mono text-primary">
                    {currency(selectedOrderForPayment.total)}
                  </span>
                </div>
              </div>

              {/* Payment Method Selector */}
              <div className="space-y-2">
                <Label>Select Payment Method</Label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: "cash", label: "Cash", icon: Wallet },
                    { id: "card", label: "Card", icon: CreditCard },
                    { id: "upi", label: "UPI Scan", icon: QrCode },
                    { id: "online", label: "Online Pay", icon: Receipt },
                  ].map((method) => {
                    const Icon = method.icon;
                    const isSelected = paymentMethod === method.id;
                    return (
                      <button
                        key={method.id}
                        type="button"
                        onClick={() => setPaymentMethod(method.id as PaymentMethod)}
                        className={`flex items-center gap-2.5 rounded-lg border p-3 text-sm font-medium transition-all ${
                          isSelected
                            ? "border-primary bg-primary/10 text-primary ring-1 ring-primary"
                            : "border-border bg-card hover:bg-muted/50 text-muted-foreground"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        {method.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Cash Change Calculator */}
              {paymentMethod === "cash" ? (
                <div className="space-y-3 rounded-lg border border-border p-3.5 bg-card">
                  <div className="space-y-1.5">
                    <Label htmlFor="tendered">Tendered Amount (₹)</Label>
                    <Input
                      id="tendered"
                      type="number"
                      value={tenderedAmount}
                      onChange={(e) => setTenderedAmount(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[Number(selectedOrderForPayment.total), 500, 1000, 2000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTenderedAmount(String(preset))}
                        className="rounded bg-muted px-2.5 py-1 font-mono text-xs font-medium hover:bg-muted-foreground/20"
                      >
                        ₹{preset}
                      </button>
                    ))}
                  </div>

                  <div className="flex justify-between items-center pt-2 border-t border-border">
                    <span className="text-xs font-semibold text-muted-foreground">CHANGE DUE:</span>
                    <span className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400">
                      {currency(changeDue)}
                    </span>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              onClick={() => submitPayment.mutate()}
              disabled={submitPayment.isPending}
              className="w-full bg-emerald-600 text-white hover:bg-emerald-700"
            >
              Complete & Print Receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Printable Thermal Receipt Modal */}
      <Dialog
        open={Boolean(receiptOrder)}
        onOpenChange={(v) => {
          if (!v) setReceiptOrder(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span>Receipt Preview</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => window.print()}
                className="no-print"
              >
                <Printer className="mr-1.5 h-4 w-4" /> Print
              </Button>
            </DialogTitle>
          </DialogHeader>

          {receiptOrder ? (
            <div
              id="printable-receipt"
              className="p-4 font-mono text-xs text-foreground bg-white dark:bg-zinc-950 border rounded-md space-y-3"
            >
              {/* Receipt Header */}
              <div className="text-center border-b pb-3 space-y-1">
                <h3 className="text-base font-bold tracking-wider uppercase">
                  Saffron Fine Dining
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  123 Culinary Avenue, Food District
                </p>
                <p className="text-[11px] text-muted-foreground">
                  GSTIN: 27AAAAA0000A1Z5 | Ph: +91 98765 43210
                </p>
              </div>

              {/* Order Info */}
              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>Order #: {receiptOrder.order_number}</span>
                  <span>{titleize(receiptOrder.order_type)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Date: {dateTime(receiptOrder.created_at)}</span>
                  <span>
                    {receiptOrder.restaurant_tables?.table_number
                      ? `Table ${receiptOrder.restaurant_tables.table_number}`
                      : ""}
                  </span>
                </div>
                {receiptOrder.customer_name ? (
                  <div>Customer: {receiptOrder.customer_name}</div>
                ) : null}
              </div>

              {/* Items Table */}
              <table className="w-full border-t border-b py-2 text-left text-[11px]">
                <thead>
                  <tr className="border-b">
                    <th className="py-1">Qty</th>
                    <th className="py-1">Item</th>
                    <th className="py-1 text-right">Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dashed">
                  {receiptOrder.order_items.map((line) => (
                    <tr key={line.id}>
                      <td className="py-1 align-top">{line.quantity}</td>
                      <td className="py-1 align-top">{line.item_name}</td>
                      <td className="py-1 align-top text-right">{currency(line.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Totals */}
              <div className="space-y-1 text-right text-[11px] pt-1">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{currency(receiptOrder.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>CGST (2.5%) + SGST (2.5%)</span>
                  <span>{currency(receiptOrder.tax)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm border-t pt-1">
                  <span>TOTAL PAID</span>
                  <span>{currency(receiptOrder.total)}</span>
                </div>
              </div>

              {/* Footer */}
              <div className="text-center border-t pt-3 space-y-1 text-[10px] text-muted-foreground">
                <p>*** Thank You For Dining With Us! ***</p>
                <p>Please visit again soon.</p>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
