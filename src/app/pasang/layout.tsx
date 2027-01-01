import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Pasang Aplikasi Cyyrell Admin & Cyyrell Store",
  description:
    "Cara pasang aplikasi web Cyyrell Admin dan Cyyrell Store (PWA) ke layar utama Android maupun iPhone. Isinya tetap web resmi Cyyrell.",
  alternates: { canonical: "/pasang" },
};

export default function PasangLayout({ children }: { children: React.ReactNode }) {
  return children;
}
