"use client"
import type { CSSProperties } from "react"
import { useRouter } from "next/navigation"
import { Gift, Snowflake, TreePine } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useLobby } from "@/contexts/lobby-context"
import { useCasinoSettings } from "@/hooks/useCasinoSettings"
import ROUTER from "@/routes"
import { christmasFont } from "@/lib/fonts"
import { cn } from "@/lib/utils"
import GameCard from "./game-card"

// Deterministic layouts: no Math.random, so every render places them the same.
const FLAKES = Array.from({ length: 22 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  size: 6 + ((i * 7) % 9),
  duration: 7 + ((i * 5) % 8),
  delay: -((i * 3.3) % 14),
  drift: ((i % 5) - 2) * 14,
  opacity: 0.45 + ((i * 13) % 50) / 100,
}))

// Landscape cards (4:3) in a centered flex row, so a short list doesn't leave
// the right side empty. Fewer columns than SECTION_GRID (3/4/5/6) to make them
// wider; widths subtract the gaps (gap-1.5 base, gap-2 from sm).
const ROW = "flex flex-wrap justify-center gap-1.5 sm:gap-2"
const ITEM_WIDTH =
  "w-[calc((100%_-_0.75rem)/3)] sm:w-[calc((100%_-_1.5rem)/4)] md:w-[calc((100%_-_2rem)/5)] xl:w-[calc((100%_-_2.5rem)/6)]"
const CARD_ASPECT = "aspect-[4/3]"

const LIGHT_COLORS = ["#ef4444", "#facc15", "#22c55e", "#3b82f6", "#f97316"]
const LIGHTS = Array.from({ length: 28 }, (_, i) => ({
  color: LIGHT_COLORS[i % LIGHT_COLORS.length],
  delay: (i % 4) * 0.4,
}))

function Holly({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 40" className={className} aria-hidden>
      <path d="M32 22 C22 6 8 10 2 4 C6 12 4 20 10 24 C16 22 22 26 32 22Z" fill="#15803d" />
      <path d="M32 22 C42 6 56 10 62 4 C58 12 60 20 54 24 C48 22 42 26 32 22Z" fill="#166534" />
      <path d="M32 22 C22 8 10 12 4 6" stroke="#052e16" strokeWidth="1" fill="none" opacity="0.5" />
      <path d="M32 22 C42 8 54 12 60 6" stroke="#052e16" strokeWidth="1" fill="none" opacity="0.5" />
      <circle cx="28" cy="26" r="5" fill="#dc2626" />
      <circle cx="36" cy="26" r="5" fill="#b91c1c" />
      <circle cx="32" cy="32" r="5" fill="#ef4444" />
      <circle cx="30.5" cy="30.5" r="1.5" fill="#fff" opacity="0.6" />
    </svg>
  )
}

function Ornament({ color, className, style }: { color: string; className?: string; style?: CSSProperties }) {
  return (
    <div className={`xmas-sway flex flex-col items-center ${className ?? ""}`} style={style} aria-hidden>
      <div className="w-px h-5 bg-amber-200/60" />
      <div className="w-2 h-1.5 rounded-sm bg-amber-300" />
      <div
        className="w-5 h-5 rounded-full shadow-lg"
        style={{ background: `radial-gradient(circle at 35% 30%, #fff8 0 15%, ${color} 45%, #0006 100%)` }}
      />
    </div>
  )
}

/**
 * Seasonal Christmas section, enabled and filled from the admin panel
 * (settings → casino → Navidad). Its games come with the /lobby payload.
 */
export function ChristmasSection() {
  const lobby = useLobby()
  const { christmasPromo } = useCasinoSettings()
  const { user } = useAuth()
  const router = useRouter()

  const games = lobby?.data?.christmasGames ?? []
  if (!christmasPromo?.enabled || games.length === 0) return null

  const handleGameClick = (gameId: string) => {
    const playUrl = `${ROUTER.USER_GAME_PLAY}/${gameId}/play`
    if (user) router.push(playUrl)
    else router.push(`${ROUTER.LOGIN}?redirect=${encodeURIComponent(playUrl)}`)
  }

  return (
    <section className="w-full px-4 py-3">
      <div className="relative overflow-hidden rounded-2xl border border-red-500/30 bg-gradient-to-br from-[#5b0d14] via-[#2a0a10] to-[#0b3b24] shadow-[0_0_30px_-8px_rgba(220,38,38,0.55)]">
        {/* Candy-cane top border */}
        <div
          className="absolute inset-x-0 top-0 h-2"
          style={{ background: "repeating-linear-gradient(-45deg, #dc2626 0 10px, #fff 10px 20px)" }}
          aria-hidden
        />

        {/* String of lights */}
        <div className="absolute inset-x-0 top-2 h-6 pointer-events-none" aria-hidden>
          <svg className="absolute inset-x-0 top-0 w-full h-4" preserveAspectRatio="none" viewBox="0 0 100 10">
            <path d="M0 2 Q 6.25 9 12.5 2 T 25 2 T 37.5 2 T 50 2 T 62.5 2 T 75 2 T 87.5 2 T 100 2" stroke="#1f2937" strokeWidth="0.6" fill="none" />
          </svg>
          <div className="absolute inset-x-0 top-1 flex justify-between px-2">
            {LIGHTS.map((l, i) => (
              <span
                key={i}
                className={`xmas-light block w-1.5 h-2.5 rounded-full ${i % 2 ? "mt-2" : "mt-0.5"} ${i >= 14 ? "hidden md:block" : ""}`}
                style={{ backgroundColor: l.color, boxShadow: `0 0 8px 2px ${l.color}`, animationDelay: `${l.delay}s` }}
              />
            ))}
          </div>
        </div>

        {/* Snowfall */}
        <div className="absolute inset-0 pointer-events-none" aria-hidden>
          {FLAKES.map((f, i) => (
            <Snowflake
              key={i}
              className="xmas-flake absolute text-white"
              style={{
                left: `${f.left}%`,
                width: f.size,
                height: f.size,
                animationDuration: `${f.duration}s`,
                animationDelay: `${f.delay}s`,
                ["--xmas-drift" as string]: `${f.drift}px`,
                ["--xmas-flake-opacity" as string]: f.opacity,
              } as CSSProperties}
            />
          ))}
        </div>

        {/* Holly in the corners */}
        <Holly className="absolute -left-2 top-6 w-16 md:w-20 -rotate-12 pointer-events-none drop-shadow" />
        <Holly className="absolute -right-2 top-6 w-16 md:w-20 rotate-12 scale-x-[-1] pointer-events-none drop-shadow" />

        {/* Hanging ornaments */}
        <Ornament color="#dc2626" className="absolute top-7 right-[18%] hidden sm:flex pointer-events-none" />
        <Ornament color="#eab308" className="absolute top-7 right-[26%] hidden md:flex pointer-events-none" style={{ animationDelay: "-1s" }} />
        <Ornament color="#16a34a" className="absolute top-7 right-[34%] hidden lg:flex pointer-events-none" style={{ animationDelay: "-2s" }} />

        <div className="relative px-3 sm:px-5 pt-10 pb-4">
          {/* Long titles wrap on narrow phones: keep every line centered and the
              icons glued to the text (shrink-0) instead of pushed to the edges. */}
          <div className="flex items-center justify-center gap-2 mb-3 px-10 md:px-14">
            <TreePine className="h-5 w-5 sm:h-6 sm:w-6 shrink-0 text-green-400 drop-shadow-[0_0_6px_rgba(74,222,128,0.7)]" />
            <h2
              className={cn(
                christmasFont.className,
                "min-w-0 text-center text-balance leading-tight text-2xl sm:text-3xl font-bold tracking-wide",
                "bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent drop-shadow"
              )}
            >
              {christmasPromo.title}
            </h2>
            <Gift className="h-5 w-5 shrink-0 text-red-400 drop-shadow-[0_0_6px_rgba(248,113,113,0.7)]" />
          </div>

          <div className={ROW}>
            {games.map(game => (
              <div key={game.id} className={`${ITEM_WIDTH} rounded-xl ring-1 ring-amber-300/20`}>
                <GameCard game={game} aspectClass={CARD_ASPECT} onClick={() => handleGameClick(game.id)} />
              </div>
            ))}
          </div>
        </div>

        {/* Snow bank at the bottom */}
        <div
          className="absolute inset-x-0 bottom-0 h-3 pointer-events-none"
          style={{ background: "radial-gradient(ellipse at 50% 100%, #ffffff55 0 40%, transparent 70%)" }}
          aria-hidden
        />
      </div>
    </section>
  )
}
