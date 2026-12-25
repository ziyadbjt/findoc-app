import { useState } from "react"
import { Sparkles } from "lucide-react"
import { DEMO_MODE } from "../config/demo"

const LABELS = {
  factures: "Essayer avec 2 factures d'exemple",
  releve: "Essayer avec un relevé d'exemple",
  societe: "Essayer avec un document d'exemple",
}
const FACTORIES = { factures: "facturesExemple", releve: "releveExemple", societe: "societeExemple" }

// Propose des documents d'exemple au visiteur de la demo. N'affiche rien dans la version connectee.
export default function DemoSamples({ kind, dossierId, onFiles, disabled, style }) {
  const [loading, setLoading] = useState(false)
  if (!DEMO_MODE) return null

  const charger = async (event) => {
    event.stopPropagation()
    setLoading(true)
    try {
      const samples = await import("../api/demo/samples")
      onFiles(samples[FACTORIES[kind]](dossierId))
    } finally {
      setLoading(false)
    }
  }

  return (
    <button type="button" className="btn btn-secondary" onClick={charger} disabled={disabled || loading} style={style}>
      <Sparkles size={13} /> {LABELS[kind]}
    </button>
  )
}
