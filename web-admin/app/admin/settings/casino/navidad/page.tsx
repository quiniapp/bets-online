"use client"
import { CasinoSettingsSubpage } from "@/components/admin/casino-settings/casino-settings-subpage"
import { ChristmasPromoEditor } from "@/components/admin/casino-settings/christmas-promo-editor"
import { DEFAULT_CHRISTMAS_PROMO_TITLE, type ChristmasPromo } from "helper"

// An API older than the christmas_promo column omits the field; fall back to a
// disabled, empty section instead of crashing the page.
const EMPTY_PROMO: ChristmasPromo = { enabled: false, title: DEFAULT_CHRISTMAS_PROMO_TITLE, gameIds: [] }

export default function ChristmasSettingsPage() {
  return (
    <CasinoSettingsSubpage
      title="Navidad"
      description="Sección especial navideña del home: activala o desactivala y elegí sus juegos. Mientras esté activa reemplaza al banner principal."
    >
      {({ settings, saving, handleSave }) => (
        <ChristmasPromoEditor
          promo={settings.christmasPromo ?? EMPTY_PROMO}
          saving={saving}
          onSave={promo => handleSave({ christmasPromo: promo })}
        />
      )}
    </CasinoSettingsSubpage>
  )
}
