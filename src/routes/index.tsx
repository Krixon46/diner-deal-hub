import { createFileRoute, Link } from "@tanstack/react-router";
import { ChefHat, LayoutDashboard, ReceiptText, UtensilsCrossed } from "lucide-react";

import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Saffron POS — Restaurant Management System" },
      {
        name: "description",
        content:
          "Run daily restaurant operations from one screen: orders, menu, tables, staff roles and live revenue metrics.",
      },
      { property: "og:title", content: "Saffron POS — Restaurant Management System" },
      {
        property: "og:description",
        content:
          "Orders, menu, tables and staff management for modern restaurants, with live dashboard metrics.",
      },
    ],
  }),
  component: Landing,
});

const FEATURES = [
  {
    icon: LayoutDashboard,
    title: "Live dashboard",
    text: "Today's revenue, order count, occupied tables and low-stock alerts at a glance.",
  },
  {
    icon: ReceiptText,
    title: "Order flow",
    text: "Dine-in, takeaway and delivery orders moved from pending through to served.",
  },
  {
    icon: UtensilsCrossed,
    title: "Menu control",
    text: "Categories, prices, photos, stock levels and availability toggles.",
  },
  {
    icon: ChefHat,
    title: "Floor status",
    text: "Table capacity and status kept current for the whole team.",
  },
];

function Landing() {
  return (
    <div className="min-h-screen bg-sidebar text-sidebar-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <div className="flex items-center gap-2.5">
          <span className="rounded-lg bg-primary p-2 text-primary-foreground">
            <UtensilsCrossed className="h-5 w-5" />
          </span>
          <span className="font-semibold">Saffron POS</span>
        </div>
        <Button asChild size="sm">
          <Link to="/auth">Staff sign in</Link>
        </Button>
      </header>

      <section className="mx-auto max-w-6xl px-5 pt-10 pb-16 sm:pt-20">
        <p className="text-xs font-semibold tracking-widest text-primary uppercase">
          Restaurant management system
        </p>
        <h1 className="mt-4 max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">
          Every order, table and dish in one place.
        </h1>
        <p className="mt-4 max-w-xl text-sidebar-foreground/70">
          A POS-style workspace for restaurant staff and managers — built for the floor, the kitchen
          pass and the back office.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link to="/auth">Open the workspace</Link>
          </Button>
        </div>

        <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div
              key={title}
              className="rounded-xl border border-sidebar-border bg-sidebar-accent/40 p-5"
            >
              <Icon className="h-5 w-5 text-primary" />
              <h2 className="mt-3 text-sm font-semibold">{title}</h2>
              <p className="mt-1.5 text-sm text-sidebar-foreground/70">{text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
