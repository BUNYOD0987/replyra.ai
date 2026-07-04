"use client";

import { useCallback, useRef, useState, useEffect } from "react";
import ReactFlow, {
  Background,
  Controls,
  addEdge,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type Connection,
  type NodeTypes,
} from "reactflow";
import "reactflow/dist/style.css";
import { useTranslations } from "next-intl";
import { Save, Check, Loader2 } from "lucide-react";

const NODE_DEFS = [
  { type: "start", labelKey: "start", color: "gold", icon: "▶" },
  { type: "ai", labelKey: "ai", color: "lapis", icon: "✦" },
  { type: "message", labelKey: "message", color: "muted", icon: "✉" },
  { type: "condition", labelKey: "condition", color: "gold", icon: "◇" },
  { type: "action", labelKey: "action", color: "lapis", icon: "⚡" },
  { type: "delay", labelKey: "delay", color: "muted", icon: "⏱" },
  { type: "api", labelKey: "api", color: "lapis", icon: "{ }" },
  { type: "webhook", labelKey: "webhook", color: "muted", icon: "⇄" },
  { type: "handoff", labelKey: "handoff", color: "gold", icon: "☻" },
  { type: "finish", labelKey: "finish", color: "gold", icon: "✓" },
] as const;

const colorMap: Record<string, { border: string; bg: string; text: string }> = {
  gold: { border: "#f2c661", bg: "rgba(242,198,97,0.08)", text: "#f2c661" },
  lapis: { border: "#2d7dd2", bg: "rgba(45,125,210,0.08)", text: "#4ba3ff" },
  muted: { border: "rgba(245,239,224,0.12)", bg: "rgba(255,255,255,0.02)", text: "#8993ab" },
};

function CustomNode({ data }: { data: { label: string; nodeType: string } }) {
  const def = NODE_DEFS.find((n) => n.type === data.nodeType);
  const c = def ? colorMap[def.color] : colorMap.muted;
  return (
    <div
      style={{ borderColor: c.border, background: c.bg, color: c.text }}
      className="px-4 py-2.5 rounded-xl border-2 text-xs font-medium flex items-center gap-2 min-w-[120px]"
    >
      <span className="text-sm">{def?.icon}</span>
      {data.label}
    </div>
  );
}

const nodeTypes: NodeTypes = { custom: CustomNode };

export default function FlowEditor({
  agentId,
  initialNodes,
  initialEdges,
}: {
  agentId: string;
  initialNodes: Node[];
  initialEdges: Edge[];
}) {
  const t = useTranslations("workflowB");
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge({ ...params, animated: true }, eds)),
    [setEdges]
  );

  // Autosave (debounced) on change
  const triggerSave = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaveState("saving");
    saveTimer.current = setTimeout(async () => {
      try {
        await fetch("/api/workflows", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            agentId,
            nodesJson: JSON.stringify(nodes),
            edgesJson: JSON.stringify(edges),
          }),
        });
        setSaveState("saved");
        setTimeout(() => setSaveState("idle"), 1500);
      } catch {
        setSaveState("idle");
      }
    }, 1000);
  }, [agentId, nodes, edges]);

  useEffect(() => {
    triggerSave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, edges]);

  function addNode(type: string, labelKey: string) {
    const newNode: Node = {
      id: `${type}-${Date.now()}`,
      type: "custom",
      position: { x: Math.random() * 250 + 50, y: Math.random() * 250 + 50 },
      data: { label: t(`nodes.${labelKey}`), nodeType: type },
    };
    setNodes((nds) => [...nds, newNode]);
  }

  function manualSave() {
    setSaveState("saving");
    fetch("/api/workflows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId,
        nodesJson: JSON.stringify(nodes),
        edgesJson: JSON.stringify(edges),
      }),
    }).then(() => {
      setSaveState("saved");
      setTimeout(() => setSaveState("idle"), 1500);
    });
  }

  return (
    <div className="grid lg:grid-cols-[200px_1fr] gap-4 h-[600px]">
      {/* Palette */}
      <div className="card-pro rounded-2xl p-4 overflow-y-auto">
        <p className="text-[10px] font-[var(--font-mono)] uppercase tracking-[0.2em] text-[var(--color-muted)]/70 mb-3">
          Nodes
        </p>
        <div className="grid grid-cols-2 gap-2">
          {NODE_DEFS.map((n) => (
            <button
              key={n.type}
              onClick={() => addNode(n.type, n.labelKey)}
              style={{ borderColor: colorMap[n.color].border, color: colorMap[n.color].text }}
              className="rounded-lg border px-2 py-2.5 text-[11px] flex flex-col items-center gap-1 hover:scale-105 transition-transform"
            >
              <span className="text-sm">{n.icon}</span>
              {t(`nodes.${n.labelKey}`)}
            </button>
          ))}
        </div>
      </div>

      {/* Canvas */}
      <div className="card-pro rounded-2xl overflow-hidden relative">
        <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
          {saveState === "saving" && (
            <span className="flex items-center gap-1.5 text-[11px] text-[var(--color-muted)] bg-[var(--color-ink)]/80 px-2.5 py-1 rounded-full">
              <Loader2 className="h-3 w-3 animate-spin" /> Saqlanmoqda…
            </span>
          )}
          {saveState === "saved" && (
            <span className="flex items-center gap-1.5 text-[11px] text-[#3ddc84] bg-[var(--color-ink)]/80 px-2.5 py-1 rounded-full">
              <Check className="h-3 w-3" /> Saqlandi
            </span>
          )}
          <button
            onClick={manualSave}
            className="flex items-center gap-1.5 text-xs bg-[var(--color-gold)] text-[var(--color-ink)] px-3 py-1 rounded-full font-medium hover:bg-[var(--color-gold-soft)]"
          >
            <Save className="h-3 w-3" /> {t("save")}
          </button>
        </div>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          nodeTypes={nodeTypes}
          fitView
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={20} size={1} color="rgba(245,239,224,0.06)" />
          <Controls className="!bg-[var(--color-ink-2)] !border-[var(--color-line)]" />
        </ReactFlow>
      </div>
    </div>
  );
}
