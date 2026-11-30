import { AuthForms } from "@/components/auth/AuthForms";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const initialError = error === "confirm" ? "E-posta doğrulama bağlantısı geçersiz veya süresi dolmuş." : undefined;

  return (
    <main className="grid min-h-full lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="shell-surface flex flex-col justify-between px-10 py-10 text-star lg:px-14 lg:py-14">
        <div>
          <p className="font-display text-[3.5rem] leading-none font-medium tracking-wide">Mikro-ERP</p>
          <p className="mt-4 max-w-sm text-lg leading-snug text-star/70">
            Takımın parça talepleri, onaylar ve sezon bütçesi tek yerde.
          </p>
        </div>

        {/* Menüdeki yörünge çizgisi ve ara noktaların küçük bir önizlemesi */}
        <ul aria-label="Uygulamada neler var" className="relative mt-12 hidden space-y-4 lg:block">
          <span aria-hidden className="absolute top-2 bottom-2 left-[8px] border-l border-dashed border-orbit/60" />
          {[
            ["Talep aç", "Katalogdan ya da serbest metinden sipariş talebi oluştur."],
            ["Onayla ve satın al", "Finans ve Kaptan, talepleri bütçe limitine göre onaylar."],
            ["Bütçeyi izle", "1.000.000 TL sezon limitinin ne kadarının kullanıldığını gör."],
          ].map(([title, body], i) => (
            <li key={title} className="relative flex gap-4">
              <span
                aria-hidden
                className={`relative mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full border-2 ${
                  i === 0 ? "border-signal bg-signal" : "border-orbit bg-shell"
                }`}
              >
                <span className="size-1.5 rounded-full bg-shell-deep" />
              </span>
              <span>
                <span className="block font-medium text-star">{title}</span>
                <span className="block text-sm text-star/60">{body}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm space-y-6">
          <div>
            <h1>Giriş veya üyelik başvurusu</h1>
            <p className="mt-1 text-sm text-muted-foreground">Yeni üyeyseniz başvuru formunu doldurun; Kaptan onayladığında erişiminiz açılır.</p>
          </div>
          <AuthForms initialError={initialError} />
        </div>
      </section>
    </main>
  );
}
