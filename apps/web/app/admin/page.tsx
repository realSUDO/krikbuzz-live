import type { Metadata } from "next";
import { AdminDashboard } from "@/components/admin/admin-dashboard";

export const metadata: Metadata = {
  title: "Admin Console — Krikbuzz Live",
  description: "Simulation controls, live telemetry, and AI usage monitoring.",
};

export default function AdminPage() {
  return <AdminDashboard />;
}
