import { expect, test, type Page } from "@playwright/test";

/**
 * Silme ve kurtarma yolları: tek belge, ihale (sonradan geri alma) ve ödeme olayı.
 * Veri `scripts/seed_e2e.py` ile her koşuda yeniden kurulur.
 */

const PASSWORD = "e2e-password-123";
const TENDER = "E2E Silme İhalesi";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("E-posta").fill(email);
  await page.getByLabel("Parola").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await page.waitForURL(/\/panel/);
}

test("tek belge silinir; öbür belge ve ihale yerinde kalır", async ({ page }) => {
  await login(page, "e2e@tenderiq-e2e.com");
  await page.goto("/tenders");
  await page.getByRole("link", { name: TENDER, exact: true }).first().click();
  await expect(page.getByText("silinecek.pdf").first()).toBeVisible();

  // Vazgeçmek hiçbir şeyi silmez.
  await page.getByRole("button", { name: "Belgeyi sil: silinecek.pdf" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Vazgeç" }).click();
  await expect(page.getByText("silinecek.pdf").first()).toBeVisible();

  await page.getByRole("button", { name: "Belgeyi sil: silinecek.pdf" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Belgeyi sil" }).click();
  await expect(page.getByRole("button", { name: "Belgeyi sil: silinecek.pdf" })).toHaveCount(0);

  await page.reload();
  await expect(page.getByText("kalacak.pdf").first()).toBeVisible();
  await expect(page.getByText("silinecek.pdf")).toHaveCount(0);
});

test("silinen ihale, bildirim kapandıktan sonra da listeden geri alınır", async ({ page }) => {
  await login(page, "e2e@tenderiq-e2e.com");
  await page.goto("/tenders");
  await page.getByRole("link", { name: TENDER, exact: true }).first().click();
  await page.getByRole("button", { name: "Sil", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sil", exact: true }).click();
  await page.waitForURL(/\/tenders$/);

  // Yenileme bildirimi götürür; geri alma yolu yine de açık olmalı.
  await page.reload();
  await expect(page.getByRole("link", { name: TENDER, exact: true })).toHaveCount(0);
  await page.getByText("Silinen ihaleler").click();
  await page.getByRole("button", { name: `Geri al: ${TENDER}`, exact: true }).click();
  await expect(page.getByText("İhale geri alındı.")).toBeVisible();
  await expect(page.getByRole("link", { name: TENDER, exact: true }).first()).toBeVisible();
});

test("yansımayan ödeme olayı yeniden işlenir ve abonelik açılır", async ({ page }) => {
  await login(page, "izleyici@tenderiq-e2e.com");
  const sidebar = page.locator("aside");
  await sidebar.getByRole("button", { name: /E2E Test Org/ }).click();
  await page.getByRole("menuitem", { name: /E2E İkinci Org/ }).click();
  await page.waitForURL(/\/panel/);
  await expect(sidebar.getByRole("button", { name: /E2E İkinci Org/ })).toBeVisible();

  await page.goto("/usage");
  await expect(page.getByRole("heading", { name: "Ödeme olayları" })).toBeVisible();
  await page.getByRole("button", { name: /^Yeniden işle: Abonelik başladı/ }).first().click();
  await expect(page.getByText("Ödeme olayı işlendi, aboneliğiniz güncellendi.")).toBeVisible();
  await expect(page.getByText("Sıradaki tahsilat")).toBeVisible();
});
