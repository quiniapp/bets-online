"use client"
import { CasinoSettingsSubpage } from "@/components/admin/casino-settings/casino-settings-subpage"
import { ChristmasPromoEditor } from "@/components/admin/casino-settings/christmas-promo-editor"

export default function ChristmasSettingsPage() {
  return (
    <CasinoSettingsSubpage
      title="Navidad"
      description="Sección especial navideña del home: activala o desactivala y elegí sus juegos."
    >
      {({ settings, saving, handleSave }) => (
        <ChristmasPromoEditor
          promo={settings.christmasPromo}
          saving={saving}
          onSave={promo => handleSave({ christmasPromo: promo })}
        />
      )}
    </CasinoSettingsSubpage>
  )
}
