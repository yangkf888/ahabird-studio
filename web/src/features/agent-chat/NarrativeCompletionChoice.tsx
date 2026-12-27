export function NarrativeCompletionChoice({ checked, disabled, onChange, reply = false, newTask = false }: {
  checked: boolean; disabled: boolean; onChange: (value: boolean) => void; reply?: boolean; newTask?: boolean;
}) {
  const label = reply ? "补充后自动完成原目标" : newTask ? "下次发送新任务时自动完成" : "本轮自动完成";
  return <label className="narrative-completion-choice">
    <input type="checkbox" checked={checked} disabled={disabled} aria-label={label} onChange={event => onChange(event.target.checked)} />
    <span><strong>{label}</strong><small>勾选后自动采用目标内的文本候选，到所选阶段停止。默认逐步确认。</small></span>
  </label>;
}
