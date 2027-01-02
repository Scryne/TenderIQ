"use client";

import { Menu } from "lucide-react";
import { useEffect, useRef } from "react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Dar ekranda bölüm menüsü. JavaScript yüklenmeden de açılır (`details`). */
export function SiteMenu({ links }: { links: readonly { href: string; label: string }[] }) {
  const ref = useRef<HTMLDetailsElement>(null);

  // Seçim, dışarı dokunma ve Esc menüyü kapatır; yoksa menü gidilen bölümü örter.
  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (ref.current?.contains(event.target as Node) === false) ref.current.open = false;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || ref.current?.open !== true) return;
      ref.current.open = false;
      ref.current.querySelector("summary")?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <details ref={ref} className="relative lg:hidden">
      <summary
        aria-label="Menü"
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          "cursor-pointer list-none [&::-webkit-details-marker]:hidden",
          links.length === 0 && "sm:hidden",
        )}
      >
        <Menu aria-hidden />
      </summary>
      <nav
        aria-label="Menü"
        className="absolute top-12 right-0 flex w-56 flex-col rounded-[14px] bg-overlay p-1.5 shadow-lg"
      >
        {[...links, { href: "/login", label: "Giriş yap" }].map((link) => (
          <a
            key={link.href}
            href={link.href}
            onClick={() => {
              if (ref.current !== null) ref.current.open = false;
            }}
            className="rounded-[9px] px-3 py-2.5 font-medium hover:bg-surface-2"
          >
            {link.label}
          </a>
        ))}
      </nav>
    </details>
  );
}
