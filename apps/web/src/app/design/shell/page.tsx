"use client";

import { ORNEK_PANEL } from "@/app/design/ornek-veri";
import { PanelView } from "@/components/panel/panel-view";
import { ShellFrame } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";

/** Kabuğun tam sayfa önizlemesi; katalog çerçevesinin dışında durur. */
export default function ShellPreviewPage() {
  return (
    <ShellFrame
      pathname="/panel"
      user={{ name: "Deniz Arslan", email: "deniz@example.com", role: "admin" }}
      orgs={[
        { id: "1", name: "Örnek Bilişim A.Ş.", isActive: true },
        { id: "2", name: "Kuzey Sistem Ltd.", isActive: false },
      ]}
      pendingDecisions={28}
      onSwitchOrg={() => undefined}
      onLogout={() => undefined}
    >
      <PanelView
        firstName="Deniz"
        data={ORNEK_PANEL}
        focus={null}
        state="ready"
        newTenderAction={<Button>Yeni ihale</Button>}
      />
    </ShellFrame>
  );
}
