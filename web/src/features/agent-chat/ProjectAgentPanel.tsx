import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Minus, PanelRightOpen } from "lucide-react";
import "./project-agent-panel.css";

// undefined means standalone; null means a panel is waiting for its header ref.
const HeaderActionsTarget = createContext<HTMLElement | null | undefined>(undefined);

type Props = {
  ariaLabel: string;
  id?: string;
  className?: string;
  hidden?: boolean;
  onClose?: () => void;
  children: ReactNode;
};

export function ProjectAgentPanel({ ariaLabel, id, className, hidden, onClose, children }: Props) {
  const [headerActionsTarget, setHeaderActionsTarget] = useState<HTMLDivElement | null>(null);
  const wasVisible = useRef(!hidden);
  useLayoutEffect(() => {
    if (wasVisible.current && hidden && id) {
      const toggle = Array.from(document.querySelectorAll<HTMLButtonElement>(".project-agent-panel__toggle"))
        .find(button => button.getAttribute("aria-controls") === id);
      toggle?.focus();
    }
    wasVisible.current = !hidden;
  }, [hidden, id]);
  return <HeaderActionsTarget.Provider value={headerActionsTarget}><aside id={id} className={["project-agent-panel", onClose && "project-agent-panel--collapsible", className].filter(Boolean).join(" ")} hidden={hidden} aria-label={ariaLabel}>
    <header className="project-agent-panel__header">
      <div className="project-agent-panel__header-actions" ref={setHeaderActionsTarget} />
      {onClose && <button type="button" title="最小化" aria-label="最小化 Agent 面板" onClick={onClose}><Minus size={18} aria-hidden="true" /></button>}
    </header>
    {children}
  </aside></HeaderActionsTarget.Provider>;
}

export function ProjectAgentPanelHeaderActions({ children }: { children: ReactNode }) {
  const target = useContext(HeaderActionsTarget);
  if (target === undefined) return children;
  return target ? createPortal(children, target) : null;
}

export function ProjectAgentPanelToggle({ controls, label, className, onClick }: {
  controls: string; label: string; className?: string; onClick: () => void;
}) {
  return <button type="button" className={["project-agent-panel__toggle", className].filter(Boolean).join(" ")}
    aria-label={label} aria-controls={controls} aria-expanded={false} onClick={onClick}>
    <PanelRightOpen size={16} aria-hidden="true" /><span>{label}</span>
  </button>;
}
