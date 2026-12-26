import { ChoiceSelect } from "../../components/ui/choice-select";
import { useEffect, useState } from "react";
import { agentImageWorkflowLabel } from "@ahabird/frontend-core/agent-skills";
import { agentSkillOutputLabel, agentSkillOutputFilter } from "@ahabird/frontend-core/agent-skill-metadata";
import { ArrowUpRight, BookOpen, Check, Copy, Search, ShoppingBag, SlidersHorizontal, Star, Wand2 } from "lucide-react";
import { AGENT_SKILL_CATEGORIES, agentSkillSubcategories, agentSkillSubcategoryLabel,
  filterAgentSkills, matchesAgentSkillCategory, findAgentSkill, familyPrimary, groupSkillEntries, type AgentSkillDescriptor } from "./skill-catalog-query";
import { skillTopicIcon } from "./skill-topic-icons";
import { readSkillPreferences, setSkillFavorite, subscribeSkillPreferences, type SkillPreferences } from "./skill-preferences";
import { AgentDialog } from "./AgentDialog";
import "./agent-skill-library.css";
const isRemakeAgentMode = (skill: AgentSkillDescriptor) => skill.execution.kind === "builtin" && skill.execution.mode.startsWith("viral_remake");

export const AGENT_SKILL_ICONS = { rewrite: Wand2, tuning: SlidersHorizontal, commerce: ShoppingBag, variant: Copy };
type Props = { scopeKey: string; onUseSkill: (id: string, exampleId?: string) => boolean | void;
  disabled?: boolean; compact?: boolean; standalone?: boolean; selectionDescription?: string; catalog: readonly AgentSkillDescriptor[] };
export function AgentSkillLibrary(props: Props) { return <ScopedSkillLibrary key={props.scopeKey} {...props} />; }
function ScopedSkillLibrary({ scopeKey, onUseSkill, disabled = false, compact = false, standalone = false, selectionDescription,
  catalog }: Props) {
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("all");
  const [subcategoryId, setSubcategoryId] = useState("all");
  const [view, setView] = useState<"topics" | "all" | "favorites">("topics");
  const favoritesOnly = view === "favorites";
  const changeView = (next: typeof view) => { setView(next); setCategoryId("all"); setSubcategoryId("all"); };
  const [delivery, setDelivery] = useState("all");
  const [expanded, setExpanded] = useState({ key: "", count: 12 });
  const [detailId, setDetailId] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<{ value: SkillPreferences; error: string }>(() => {
    try { return { value: readSkillPreferences(scopeKey), error: "" }; }
    catch (error) { return { value: { version: 1, scopeKey, favoriteIds: [] }, error: error instanceof Error ? error.message : "收藏暂时不可用。" }; }
  });
  useEffect(() => subscribeSkillPreferences(scopeKey, value => setPreferences({ value, error: "" })), [scopeKey]);
  const deliveryFor = agentSkillOutputFilter;
  const skills = filterAgentSkills({ query, categoryId, subcategoryId, favoriteIds: preferences.value.favoriteIds, favoritesOnly, catalog })
    .filter(skill => delivery === "all" || deliveryFor(skill) === delivery);
  const overview = view === "topics" && delivery === "all";
  const entries = groupSkillEntries(skills, view === "topics", query, overview);
  const [openTopic, setOpenTopic] = useState<{ title: string; section?: string } | null>(null);
  const topic = entries.find(entry => entry.topic && entry.topic.title === openTopic?.title)?.topic;
  const section = topic?.sections.find(item => item.title === openTopic?.section) ?? topic?.sections[0];
  const [familyTitle, setFamilyTitle] = useState<string | null>(null);
  const familyEntry = entries.find(entry => entry.family?.title === familyTitle && entry.members.length > 1);
  const primary = familyPrimary(familyEntry);
  const filterKey = JSON.stringify([query, categoryId, subcategoryId, view, delivery]);
  const topicCount = entries.filter(entry => entry.topic).length;
  const shown = expanded.key === filterKey ? expanded.count : topicCount + 12;
  const detail = detailId ? findAgentSkill(detailId, catalog) : null;
  const favorite = (skill: AgentSkillDescriptor) => {
    try { setPreferences({ value: setSkillFavorite(scopeKey, skill.id, !preferences.value.favoriteIds.includes(skill.id)), error: "" }); }
    catch (error) { setPreferences(previous => ({ ...previous, error: error instanceof Error ? error.message : "收藏未保存，请稍后重试。" })); }
  };
  const activateSelection = (id: string, exampleId?: string) => { if (onUseSkill(id, exampleId) !== false) { setDetailId(null); setFamilyTitle(null); setOpenTopic(null); } };
  const favoriteButton = (item: AgentSkillDescriptor) => {
    const saved = preferences.value.favoriteIds.includes(item.id);
    return <button type="button" className="agent-icon-button agent-skill-favorite" aria-label={`${saved ? "取消收藏" : "收藏"}${item.title}`} aria-pressed={saved}
      onClick={() => favorite(item)}><Star size={16} fill={saved ? "currentColor" : "none"} /></button>;
  };
  return <section className={`agent-library studio-skill-library ${compact ? "agent-library--compact" : ""}${standalone ? " agent-library--page" : ""}`} aria-label="Skill 库">
    <div className="agent-library-title">
      {standalone ? <h1>Skill 库</h1> : <h2>创作助手</h2>}
      <span className="agent-library-count"><strong>{entries.length}</strong> {topicCount ? `个创作入口 · ${skills.length} 项技能` : "项结果"}</span></div>
    <div className="agent-library-controls"><div className="agent-library-tabs" role="tablist" aria-label="Skill 范围">
      <button type="button" role="tab" aria-selected={view === "topics"} onClick={() => changeView("topics")}>创作入口</button>
      <button type="button" role="tab" aria-selected={view === "all"} onClick={() => changeView("all")}>全部 Skill</button>
      <button type="button" role="tab" aria-selected={favoritesOnly} onClick={() => changeView("favorites")}><Star size={14} />我的收藏 <span>{preferences.value.favoriteIds.length}</span></button></div>
      <div className="agent-library-tools">
        <label className="agent-library-search"><Search size={16} /><input type="search" aria-label="搜索 Skill" placeholder="搜索能力、场景或关键词" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <ChoiceSelect label="输出类型" triggerClassName="agent-library-delivery" value={delivery}
          onChange={setDelivery} options={[
            { value: "all", label: "全部输出" }, { value: "document", label: "文案 / 脚本" },
            { value: "image", label: "图片" }, { value: "video", label: "视频" }, { value: "review", label: "检查报告" }
          ]} />
      </div></div>
    {view !== "topics" && <div className="agent-library-filters" aria-label="Skill 分类">{AGENT_SKILL_CATEGORIES.filter(category => catalog.some(s => matchesAgentSkillCategory(s, category.id))).map(category => <button type="button" key={category.id}
      aria-label={`筛选：${category.label}`} aria-pressed={categoryId === category.id} onClick={() => { setCategoryId(category.id); setSubcategoryId("all"); }}>{category.label}<span>{catalog.filter(skill => matchesAgentSkillCategory(skill, category.id)).length}</span></button>)}</div>}
    {categoryId !== "all" && agentSkillSubcategories(categoryId, catalog).length > 1 && <div className="agent-library-subcategories" aria-label="Skill 子类">
      <button type="button" aria-pressed={subcategoryId === "all"} onClick={() => setSubcategoryId("all")}>全部子类</button>
      {agentSkillSubcategories(categoryId, catalog).map(child => <button type="button" key={child.id} aria-pressed={subcategoryId === child.id}
        onClick={() => setSubcategoryId(child.id)}>{child.label}<span>{catalog.filter(skill => skill.subcategoryId === child.id).length}</span></button>)}
    </div>}
    <span className="agent-library-announcement" role="status">{query ? `“${query}” · ` : ""}{skills.length} 个 Skill</span>
    {preferences.error ? <p className="agent-chat-error" role="status">{preferences.error}</p> : null}
    {favoritesOnly ? <p className="agent-library-device-note">收藏保存在当前设备的浏览器中。</p> : null}
    <div className="agent-library-grid">{entries.slice(0, shown).map(entry => {
      const { skill, family, members } = entry;
      const direct = family?.directEntry && familyPrimary(entry);
      const Icon = entry.topic ? skillTopicIcon(entry.topic.title) : AGENT_SKILL_ICONS[skill.icon];
      if (entry.topic) {
        const group = entry.topic;
        return <article key={group.title} className="agent-skill-card agent-skill-topic" data-category={skill.categoryId}>
          <div className="agent-skill-card-top"><span className="agent-skill-symbol"><Icon size={19} /></span>
            <h3><button type="button" className="agent-skill-topic-open" aria-label={`查看${group.title}的类型`}
              onClick={() => setOpenTopic({ title: group.title })}>{group.title}<ArrowUpRight size={15} /></button></h3></div>
          <p>{group.description}</p>
          <div className="agent-skill-topic-count">{group.sections.length} 种类型 · {members.length} 项技能</div>
          <footer><span>快捷使用</span><button type="button" className="agent-skill-use" aria-label={`使用${skill.title}`}
            disabled={disabled || skill.execution.kind !== "builtin"} onClick={() => activateSelection(skill.id)}>{skill.title}<ArrowUpRight size={14} /></button>
            {favoriteButton(skill)}</footer>
        </article>;
      }
      if (family && members.length > 1) return <article key={family.title} className={`agent-skill-card agent-skill-card--${skill.icon}`} data-category={skill.categoryId}>
        <div className="agent-skill-card-top"><span className="agent-skill-symbol"><Icon size={20} /></span><h3>{family.title}</h3></div>
        <p>{family.scope}</p>
        <div className="agent-skill-tags">{[...new Set(members.map(agentSkillOutputLabel))].map(label => <span key={label}>{label}</span>)}</div>
        <footer><button type="button" className={direct ? "agent-skill-details" : "agent-skill-use"} aria-label={`查看${family.title}的子能力`} onClick={() => setFamilyTitle(family.title)}>
          查看 {members.length} 项子能力{!direct && <ArrowUpRight size={16} />}</button>
          {direct && <button type="button" className="agent-skill-use" aria-label={`直接使用${family.title}`}
            disabled={disabled || direct.execution.kind !== "builtin"} onClick={() => activateSelection(direct.id)}>直接使用<ArrowUpRight size={16} /></button>}</footer>
      </article>;
      return <article key={skill.id} className={`agent-skill-card agent-skill-card--${skill.icon}`} data-category={skill.categoryId}>
        <div className="agent-skill-card-top"><span className="agent-skill-symbol"><Icon size={20} strokeWidth={1.6} /></span><h3>{skill.title}</h3>
          {favoriteButton(skill)}</div>
        <p>{skill.description}</p>
        <div className="agent-skill-tags"><span className="agent-skill-output">{agentSkillOutputLabel(skill)}</span><span>{agentSkillSubcategoryLabel(skill)}</span><span>{agentImageWorkflowLabel(skill.imageWorkflow) || (isRemakeAgentMode(skill) ? "参考视频" : skill.categoryId === "remake" ? "参考片 / 资料" : skill.id === "task_variant" ? "引用任务" : (skill.maxReferenceImages ?? (skill.delivery && skill.delivery !== "flexible" ? 3 : 0)) > 0 ? "文字 / 参考图" : "文字输入")}</span></div>
        <footer><button type="button" className="agent-skill-details" aria-label={`${skill.title}详情`} onClick={() => setDetailId(skill.id)}><BookOpen size={14} />了解详情</button>
          <button type="button" className="agent-skill-use" aria-label={`使用${skill.title}`} disabled={disabled || skill.execution.kind !== "builtin"} onClick={() => activateSelection(skill.id)}>开始创作<ArrowUpRight size={16} /></button></footer>
      </article>;
    })}</div>
    {entries.length > shown ? <div className="agent-library-more"><span>已展示 {Math.min(shown, entries.length)} / {entries.length}</span>
      <button type="button" onClick={() => setExpanded({ key: filterKey, count: shown + 12 })}>加载更多 Skill <ArrowUpRight size={15} /></button></div> : null}
    {!skills.length ? <div className="agent-library-empty"><Search size={25} /><h3>{favoritesOnly ? "还没有找到收藏的 Skill" : "没有找到相关 Skill"}</h3>
      <p>换个关键词或输出类型，或回到全部 Skill 看看。</p><button type="button" onClick={() => { setQuery(""); changeView("all"); setDelivery("all"); }}>查看全部 Skill</button></div> : null}
    {topic && section && !detail && <AgentDialog title={topic.title} onClose={() => setOpenTopic(null)} className="agent-topic-dialog">
      <div className="agent-library-filters" aria-label="创作类型">{topic.sections.map(option =>
        <button key={option.title} type="button" aria-pressed={section.title === option.title} onClick={() => setOpenTopic({ title: topic.title, section: option.title })}>
          {option.title}<span>{option.items.length}</span></button>)}</div>
      <div className="agent-topic-options">{section.items.map(item =>
        <div key={item.id} className="agent-topic-option">
          <button type="button" className="agent-topic-detail" aria-label={`${item.title}详情`} onClick={() => setDetailId(item.id)}>
            <strong>{item.title}<small>{agentSkillOutputLabel(item)}</small></strong><span>{item.description}</span>
          </button>
          {favoriteButton(item)}
          <button type="button" className="agent-topic-use" aria-label={`使用${item.title}`} disabled={disabled || item.execution.kind !== "builtin"}
            onClick={() => activateSelection(item.id)}>使用<ArrowUpRight size={13} /></button>
        </div>)}</div>
    </AgentDialog>}
    {familyEntry?.family && !detail ? <AgentDialog title={familyEntry.family.title} onClose={() => setFamilyTitle(null)} className="agent-skill-detail">
      <p>{familyEntry.family.scope}</p>
      {primary && <button type="button" className="agent-primary-button" disabled={disabled} onClick={() => activateSelection(primary.id)}>使用{familyEntry.family.title}<ArrowUpRight size={15} /></button>}
      <section className="agent-skill-examples">{familyEntry.members.map(item => <button type="button" key={item.id} onClick={() => setDetailId(item.id)}>
        <strong>{item.title}<ArrowUpRight size={15} /></strong><span>{agentSkillOutputLabel(item)} · {item.description}</span>
      </button>)}</section>
    </AgentDialog> : null}
    {detail ? <AgentDialog title={detail.title} onClose={() => setDetailId(null)} className="agent-skill-detail">
      <div className={`agent-skill-detail-intro agent-skill-card--${detail.icon}`}><span className="agent-skill-symbol">{(() => { const Icon = AGENT_SKILL_ICONS[detail.icon]; return <Icon size={28} strokeWidth={1.6} />; })()}</span>
        <p>{detail.details.purpose}</p></div>
      <div className="agent-skill-detail-lists"><section><h3>你需要准备</h3>{detail.details.inputs.map(item => <p key={item}><Check size={15} />{item}</p>)}</section>
        <section><h3>你会得到</h3>{detail.details.outputs.map(item => <p key={item}><Check size={15} />{item}</p>)}</section></div>
      <section className="agent-skill-examples"><h3>试试这样开始</h3>{detail.examples.map(example => <button key={example.id} type="button" aria-label={`试试：${example.title}`}
        disabled={disabled || detail.execution.kind !== "builtin"} onClick={() => activateSelection(detail.id, example.id)}><strong>{example.title}<ArrowUpRight size={16} /></strong><span>{example.message}</span></button>)}</section>
      <footer className="agent-dialog-footer"><span>{selectionDescription ?? (standalone ? "示例会带入 Agent 输入框，发送后才开始创作。" : "示例会填入对话框，发送后才开始创作。")}</span><button type="button" className="agent-primary-button" disabled={disabled || detail.execution.kind !== "builtin"}
        onClick={() => activateSelection(detail.id)}>使用这个 Skill <ArrowUpRight size={16} /></button></footer>
    </AgentDialog> : null}
  </section>;
}
