/** Klavye kullanıcısı menüyü atlayıp `id="icerik"` öğesine geçer. */
export function SkipLink() {
  return (
    <a
      href="#icerik"
      className="sr-only z-50 rounded-full bg-accent px-4 py-2 font-semibold text-ink-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
    >
      İçeriğe geç
    </a>
  );
}
