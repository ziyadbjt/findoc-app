import { useState } from "react"
import { FlaskConical, RotateCcw, X } from "lucide-react"
import { DEMO_MODE } from "../config/demo"

const HIDDEN_KEY = "findoc:demo:bar-hidden"

export default function DemoBar() {
  const [hidden, setHidden] = useState(() => sessionStorage.getItem(HIDDEN_KEY) === "1")
  if (!DEMO_MODE || hidden) return null

  const reset = async () => {
    const { resetState } = await import("../api/demo/store")
    resetState()
    window.location.href = "/dossiers"
  }
  const hide = () => {
    sessionStorage.setItem(HIDDEN_KEY, "1")
    setHidden(true)
  }

  return (
    <div className="demo-bar" role="status">
      <FlaskConical size={14} aria-hidden="true" />
      <span className="demo-bar__text">
        <strong>Démo</strong>
        <span className="demo-bar__detail"> · données fictives, assistant simulé, tout reste dans votre navigateur</span>
      </span>
      <button type="button" className="demo-bar__action" onClick={reset}>
        <RotateCcw size={12} aria-hidden="true" /> Réinitialiser
      </button>
      <button type="button" className="demo-bar__close" onClick={hide} aria-label="Masquer le bandeau de démo">
        <X size={13} />
      </button>
    </div>
  )
}
