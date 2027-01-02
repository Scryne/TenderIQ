import { expect, test, type Page } from "@playwright/test";

/**
 * Eksik analiz "sorun yok" gibi görünmez; izleyici çalışmayan düğme görmez;
 * çalışma alanı değişince eski alanın verisi ekranda kalmaz.
 *
 * Veri `scripts/seed_e2e.py`: "E2E Eksik Analiz İhalesi"nin bir belgesi
 * işlenememiş, bir bulgusu kaynağa bağlanamamıştır.
 */
const PASSWORD = "e2e-password-123";
const PARTIAL = "E2E Eksik Analiz İhalesi";
const READY = "E2E İnceleme İhalesi";

async function login(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("E-posta").fill(email);
  await page.getByLabel("Parola").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await page.waitForURL(/\/panel/);
}

async function openTender(page: Page, title: string): Promise<void> {
  await page.goto("/tenders");
  await page.getByRole("link", { name: title }).first().click();
  await page.waitForURL(/\/tenders\/[0-9a-f-]+$/);
}

test("işlenemeyen belge ve gizlenen bulgu ekranda söylenir", async ({ page }) => {
  await login(page, "e2e@tenderiq-e2e.com");
  // Panel: liste eksik olabilir uyarısı.
  await expect(page.getByText(/Bu liste eksik olabilir/)).toBeVisible();

  await openTender(page, PARTIAL);
  await page.goto(`${page.url()}/review`);
  const notice = page.getByText(/Analiz eksiksiz değil/);
  await expect(notice).toBeVisible();
  await expect(page.getByText(/teknik-bozuk\.docx/).first()).toBeVisible();
  await expect(page.getByText(/1 bulgu şartnamede kaynağına bağlanamadığı/)).toBeVisible();
  // Boş kategori "madde yok" demez.
  await expect(page.getByText(/analiz eksiksiz olmadığı için/)).toBeVisible();
});

test("izleyici bulguyu okur, karar düğmesi görmez", async ({ page }) => {
  await login(page, "izleyici@tenderiq-e2e.com");
  await openTender(page, READY);
  await expect(page.getByText("belge yüklemek için yöneticinizden")).toBeVisible();
  await expect(page.getByRole("button", { name: "Yükle ve analiz et" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sil", exact: true })).toHaveCount(0);

  await page.goto(`${page.url()}/review`);
  await expect(page.getByRole("button", { name: "Geçici teminat mektubu sunulmalıdır." }).first()).toBeVisible();
  await expect(page.getByTitle("Onayla")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Rapor indir" })).toHaveCount(0);

  await page.goto("/capability");
  await expect(page.getByText("İzleyici rolü beyanı değiştiremez.")).toBeVisible();
});

test("çalışma alanı değişince eski alanın ihaleleri görünmez", async ({ page }) => {
  await login(page, "izleyici@tenderiq-e2e.com");
  const sidebar = page.locator("aside");
  await sidebar.getByRole("link", { name: "İhalelerim" }).click();
  await expect(page.getByRole("link", { name: READY }).first()).toBeVisible();

  await sidebar.getByRole("button", { name: /E2E Test Org/ }).click();
  await page.getByRole("menuitem", { name: /E2E İkinci Org/ }).click();
  await page.waitForURL(/\/panel/);
  await expect(page.getByText("Panel ilk ihalenizle açılır")).toBeVisible();
  // Sayfa yenilenmeden, aynı önbellekle listeye dönülür.
  await sidebar.getByRole("link", { name: "İhalelerim" }).click();
  await expect(page.getByText("Henüz ihale projesi yok")).toBeVisible();
  await expect(page.getByText(READY)).toHaveCount(0);
});

test("bulgular yüklenemezse 'bulgu yok' denmez", async ({ page }) => {
  await login(page, "e2e@tenderiq-e2e.com");
  await openTender(page, READY);
  const broken = /\/(requirements|deliverables|risks|timeline|compliance)(\?|$)/;
  await page.route(broken, (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.goto(`${page.url()}/review`);
  await expect(page.getByText("Bulgular yüklenemedi")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Bulgu çıkarılmadı")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Tümü/ })).toHaveText("Tümü");

  // Sunucu düzelince aynı ekrandan toparlanır.
  await page.unroute(broken);
  await page.getByRole("button", { name: "Yeniden dene" }).first().click();
  await expect(page.getByTitle("Onayla").first()).toBeVisible();
});

test("kaydedilemeyen karar geri alınır ve aynı bulguda kalınır", async ({ page }) => {
  await login(page, "e2e@tenderiq-e2e.com");
  await openTender(page, READY);
  await page.goto(`${page.url()}/review`);
  const panel = page.getByRole("region", { name: "Karar" });
  const title = panel.getByRole("heading").first();
  await expect(title).toBeVisible();
  const before = await title.innerText();

  await page.route("**/api/v1/**", (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({ status: 500, body: "{}" })
      : route.continue(),
  );
  await page.getByTitle("Reddet").first().click();
  await expect(page.getByText(/güncellenemedi/)).toBeVisible();
  await expect(title).toHaveText(before);
  await expect(panel.getByTitle("Onayla")).toBeVisible();
});
