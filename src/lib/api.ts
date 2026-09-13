import { queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type AppRole = Database["public"]["Enums"]["app_role"];
export type OrderStatus = Database["public"]["Enums"]["order_status"];
export type OrderType = Database["public"]["Enums"]["order_type"];
export type TableStatus = Database["public"]["Enums"]["table_status"];

export type MenuCategory = Database["public"]["Tables"]["menu_categories"]["Row"];
export type MenuItem = Database["public"]["Tables"]["menu_items"]["Row"];
export type RestaurantTable = Database["public"]["Tables"]["restaurant_tables"]["Row"];
export type Order = Database["public"]["Tables"]["orders"]["Row"];
export type OrderItem = Database["public"]["Tables"]["order_items"]["Row"];

function unwrap<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

/** Current user's profile + roles. Roles live in their own table (never on the profile). */
export const meQueryOptions = () =>
  queryOptions({
    queryKey: ["me"],
    queryFn: async () => {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw new Error("Not signed in");
      const user = userData.user;

      const [profileRes, rolesRes] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", user.id),
      ]);

      const roles = (rolesRes.data ?? []).map((r) => r.role as AppRole);
      return {
        id: user.id,
        email: user.email ?? "",
        fullName: profileRes.data?.full_name || (user.email ?? "").split("@")[0],
        phone: profileRes.data?.phone ?? null,
        roles,
        isManager: roles.includes("admin") || roles.includes("manager"),
        isAdmin: roles.includes("admin"),
      };
    },
    staleTime: 60_000,
  });

export const categoriesQueryOptions = () =>
  queryOptions({
    queryKey: ["menu_categories"],
    queryFn: async () =>
      unwrap(
        await supabase
          .from("menu_categories")
          .select("*")
          .order("sort_order", { ascending: true }),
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
};

export const ordersQueryOptions = () =>
  queryOptions({
    queryKey: ["orders"],
    queryFn: async () =>
      unwrap(
        await supabase
          .from("orders")
          .select("*, restaurant_tables(table_number), order_items(*)")
          .order("created_at", { ascending: false })
          .limit(200),
      ) as OrderWithDetails[],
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

export const ORDER_FLOW: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "served",
];

export function nextStatus(status: OrderStatus): OrderStatus | null {
  const index = ORDER_FLOW.indexOf(status);
  if (index === -1 || index === ORDER_FLOW.length - 1) return null;
  return ORDER_FLOW[index + 1]!;
}
