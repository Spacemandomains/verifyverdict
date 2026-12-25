import type { ReactNode } from "react";
import { BRAND } from "@/lib/agent-config";
export const metadata = { title: `${BRAND.name} - verify a seller before your agent pays`, description: BRAND.tagline };
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en"><body style={{ margin: 0, fontFamily: "system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif", background: "#fffaf0", color: "#173f35" }}>
      {children}
    </body></html>
  );
}
