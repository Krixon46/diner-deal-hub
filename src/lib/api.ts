import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type AppRole = Database["public"]["Enums"]["app_role"];
export type OrderStatus = Database["public"]["Enums"]["order_status"];
export type OrderType = Database["public"]["Enums"]["order_type"];
export type TableStatus = Database["public"]["Enums"]["table_status"];
export type PaymentMethod = Database["public"]["Enums"]["payment_method"];
export type PaymentStatus = Database["public"]["Enums"]["payment_status"];

export type MenuCategory = Database["public"]["Tables"]["menu_categories"]["Row"];
export type MenuItem = Database["public"]["Tables"]["menu_items"]["Row"];
export type RestaurantTable = Database["public"]["Tables"]["restaurant_tables"]["Row"];
export type Order = Database["public"]["Tables"]["orders"]["Row"];
export type OrderItem = Database["public"]["Tables"]["order_items"]["Row"];
export type Payment = Database["public"]["Tables"]["payments"]["Row"];

function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

/** Current user's profile + roles. Roles live in their own table (never on the profile). */
export const meQueryOptions = () =>
  queryOptions({
    queryKey: ["me"],
    queryFn: async () => {
      // 1. Require a valid Supabase session — this is the source of truth
      const { data: userData } = await supabase.auth.getUser();
      if (!userData?.user) {
        // Clear stale cache
        if (typeof window !== "undefined") {
          localStorage.removeItem("saffron_pos_local_user");
        }
        throw new Error("Not signed in");
      }

      const userId = userData.user.id;
      const email = userData.user.email ?? "";
      const cleanEmail = email.toLowerCase();
      const isManagerEmail =
        cleanEmail.includes("admin") ||
        cleanEmail.includes("manager") ||
        cleanEmail === "admin@saffron.pos";

      // 2. Fetch profile and roles from DB
      const [profileRes, rolesRes] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", userId),
      ]);

      const fullName =
        profileRes.data?.full_name ||
        userData.user.user_metadata?.full_name ||
        email.split("@")[0];

      // 3. Determine roles — DB first, then email-based fallback
      let roles: AppRole[] = (rolesRes.data ?? []).map((r) => r.role as AppRole);
      if (roles.length === 0) {
        // Fallback: infer from email (first login before trigger fires)
        roles = isManagerEmail ? ["admin", "manager", "staff"] : ["staff"];
      }

      const isManager = roles.includes("admin") || roles.includes("manager");
      const isAdmin = roles.includes("admin");

      // 4. Cache for fast UI rendering (supplementary only)
      if (typeof window !== "undefined") {
        localStorage.setItem(
          "saffron_pos_local_user",
          JSON.stringify({
            id: userId,
            email,
            fullName,
            roles,
            isManager,
            isAdmin,
          }),
        );
      }

      return {
        id: userId,
        email,
        fullName,
        phone: profileRes.data?.phone ?? null,
        roles,
        isManager,
        isAdmin,
      };
    },
    staleTime: 60_000,
  });

export const categoriesQueryOptions = () =>
  queryOptions({
    queryKey: ["menu_categories"],
    queryFn: async () =>
      unwrap(
        await supabase.from("menu_categories").select("*").order("sort_order", { ascending: true }),
      ),
  });

export const menuItemsQueryOptions = () =>
  queryOptions({
    queryKey: ["menu_items"],
    queryFn: async () =>
      unwrap(
        await supabase
          .from("menu_items")
          .select("*, menu_categories(name)")
          .order("name", { ascending: true }),
      ) as (MenuItem & { menu_categories: { name: string } | null })[],
  });

export const tablesQueryOptions = () =>
  queryOptions({
    queryKey: ["restaurant_tables"],
    queryFn: async () =>
      unwrap(
        await supabase
          .from("restaurant_tables")
          .select("*")
          .order("table_number", { ascending: true }),
      ),
  });

export type OrderWithDetails = Order & {
  restaurant_tables: { table_number: string } | null;
  order_items: OrderItem[];
  payments?: Payment[];
};

export const ordersQueryOptions = () =>
  queryOptions({
    queryKey: ["orders"],
    queryFn: async () =>
      unwrap(
        await supabase
          .from("orders")
          .select("*, restaurant_tables(table_number), order_items(*), payments(*)")
          .order("created_at", { ascending: false })
          .limit(200),
      ) as OrderWithDetails[],
  });

export const paymentsQueryOptions = () =>
  queryOptions({
    queryKey: ["payments"],
    queryFn: async () =>
      unwrap(await supabase.from("payments").select("*").order("created_at", { ascending: false })),
  });

export const staffQueryOptions = () =>
  queryOptions({
    queryKey: ["staff"],
    queryFn: async () => {
      const profiles = unwrap(
        await supabase.from("profiles").select("*").order("full_name", { ascending: true }),
      );
      const roles = unwrap(await supabase.from("user_roles").select("user_id, role"));
      return profiles.map((p) => ({
        ...p,
        roles: roles.filter((r) => r.user_id === p.id).map((r) => r.role as AppRole),
      }));
    },
  });

/** Signed URL for a private menu image path. */
export async function menuImageUrl(path: string | null) {
  if (!path) return null;
  const { data } = await supabase.storage.from("menu-images").createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

export const ORDER_FLOW: OrderStatus[] = ["pending", "confirmed", "preparing", "ready", "served"];

export function nextStatus(status: OrderStatus): OrderStatus | null {
  const index = ORDER_FLOW.indexOf(status);
  if (index === -1 || index === ORDER_FLOW.length - 1) return null;
  return ORDER_FLOW[index + 1]!;
}

export async function processPayment(orderId: string, method: PaymentMethod, amount: number) {
  const { data: paymentData, error: paymentError } = await supabase
    .from("payments")
    .insert({
      order_id: orderId,
      method,
      amount,
      status: "paid",
      paid_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (paymentError) throw new Error(paymentError.message);

  // Update order status to served if appropriate or update status
  const { error: orderError } = await supabase
    .from("orders")
    .update({ status: "served", updated_at: new Date().toISOString() })
    .eq("id", orderId);

  if (orderError) throw new Error(orderError.message);

  return paymentData;
}
