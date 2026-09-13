# Restaurant Hub

Build a full-stack Restaurant Management System for a modern restaurant.

Goal

Create a professional, responsive web application that allows restaurant staff and administrators to manage daily restaurant operations.

Technology

React + TypeScript, using the framework supported by the current Lovable project.

Tailwind CSS for styling.

Supabase for PostgreSQL database, authentication, and storage.

Use a clean, modular architecture with reusable components.

Prepare the project for GitHub synchronization and local development in VS Code.

Initial modules

Admin dashboard with revenue, orders, active tables, and low-stock metrics.

Authentication with role-based access for admin, manager, cashier, and staff.

Menu management with food categories, item names, prices, descriptions, images, and availability.

Restaurant table management with table numbers, capacity, and status.

Order management with dine-in, takeaway, and delivery order types.

Order status tracking: pending, confirmed, preparing, ready, served, and cancelled.

Responsive layout for desktop, tablet, and mobile.

Design

Use a professional restaurant POS-inspired design with a sidebar, dashboard cards, clear tables, readable typography, and a consistent color system. Make the application functional, not just a static UI.

Database

Design a normalized PostgreSQL schema for users, roles, menu categories, menu items, restaurant tables, orders, order items, and payments. Include appropriate relationships, constraints, and secure Row Level Security policies.

Development approach

Start with the project foundation, database schema, authentication, and dashboard. Do not implement every advanced feature at once. Keep the code organized and explain important architectural decisions. Ensure the application runs correctly before adding the next module.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/f0c9604d-b2a7-4255-bde4-940b9bd1951b).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
