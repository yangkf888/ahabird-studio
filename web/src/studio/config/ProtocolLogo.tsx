// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms under AGPLv3 Section 7 are in the root NOTICE.
import Claude from "@lobehub/icons/es/Claude/components/Color"
import { Box } from "lucide-react"
import { ModelFamilyIcon, resolveModelFamilyIcon } from "../../components/ui/model-family-icon"

export function ProtocolLogo({ model, size }: { model: string; size: number }) {
  return (
    <span aria-hidden="true" className="cfg-family-icon">
      {/claude|anthropic/i.test(model) ? (
        <Claude size={size} />
      ) : resolveModelFamilyIcon({ model }) ? (
        <ModelFamilyIcon size={size} item={{ model }} />
      ) : (
        <Box size={size - 1} />
      )}
    </span>
  )
}
