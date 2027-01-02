import Link from "next/link";

import { AuthNotice } from "@/components/auth/auth-layout";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Sayfa bulunamadı" };

export default function NotFound() {
  return (
    <AuthNotice title="Sayfa bulunamadı">
      <p>Bağlantı taşınmış ya da ihale silinmiş olabilir. Panelden devam edebilirsiniz.</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link href="/panel">Panele git</Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href="/tenders">İhalelerim</Link>
        </Button>
      </div>
    </AuthNotice>
  );
}
