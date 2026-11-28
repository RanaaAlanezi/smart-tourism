import { Globe } from "lucide-react";
import { WebLink } from "@/lib/types";
import { useLang } from "@/lib/i18n";

// The web pages an assistant answer was written from, under the answer, so
// a visitor can check what it says.
export function WebSourceLinks({ links }: { links?: WebLink[] }) {
  const { t } = useLang();
  if (!links?.length) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
      <span style={{ color: "var(--text-muted)" }}>{t("المصادر:", "Sources:")}</span>
      {links.map((link) => (
        <a
          key={link.url}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold transition hover:brightness-110"
          style={{ borderColor: "var(--brand-line)" }}
        >
          <Globe size={12} color="var(--brand-gold)" />
          {t("ويكيبيديا", "Wikipedia")}: {link.title}
        </a>
      ))}
    </div>
  );
}
