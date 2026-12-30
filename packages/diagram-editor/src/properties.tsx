import { Copy, Group, Plus, Trash2, X } from "lucide-react";
import {
  changeRects,
  findGroup,
  findNode,
  type ItemKey,
  rerouteEdge,
  setEdgePoints,
  trimPage,
  updateEdgeById,
  updateGroup,
  updateNode,
} from "./changes";
import {
  CheckField,
  NumberField,
  PanelSection,
  TextField,
  ToneField,
} from "./fields";
import type {
  DiagramData,
  DiagramEdge,
  DiagramGroup,
  DiagramLegendItem,
  DiagramNode,
} from "./format";
import { addBend, parsePath, type Rect } from "./geometry";
import type { Selection } from "./selection";
import type { Commit } from "./use-history";

type PanelProps = { diagram: DiagramData; commit: Commit };

/** Turning a flag off removes it, so the JSON stays short */
const toFlag = (isOn: boolean) => isOn || undefined;

function RectFields({
  diagram,
  commit,
  itemKey,
  rect: { x, y, width, height },
}: PanelProps & { itemKey: ItemKey; rect: Rect }) {
  const rect = { x, y, width, height };
  const change = (part: Partial<Rect>) =>
    commit(changeRects(diagram, new Map([[itemKey, { ...rect, ...part }]])));
  return (
    <PanelSection title="Position and size">
      <div className="dgm-grid">
        <NumberField
          label="X"
          onChange={(value) => change({ x: value })}
          value={x}
        />
        <NumberField
          label="Y"
          onChange={(value) => change({ y: value })}
          value={y}
        />
        <NumberField
          label="Width"
          min={10}
          onChange={(value) => change({ width: value })}
          value={width}
        />
        <NumberField
          label="Height"
          min={10}
          onChange={(value) => change({ height: value })}
          value={height}
        />
      </div>
    </PanelSection>
  );
}

function NodePanel({
  diagram,
  commit,
  itemKey,
  node,
}: PanelProps & { itemKey: ItemKey; node: DiagramNode }) {
  const change = (part: Partial<DiagramNode>, field: string) =>
    commit(updateNode(diagram, itemKey, part), `${itemKey}.${field}`);
  return (
    <>
      <PanelSection title="Box">
        <TextField
          label="Title"
          onChange={(title) => change({ title }, "title")}
          value={node.title}
        />
        <TextField
          label="Second line"
          onChange={(subtitle) => change({ subtitle }, "subtitle")}
          value={node.subtitle}
        />
        <TextField
          label="Third line"
          onChange={(note) => change({ note }, "note")}
          value={node.note}
        />
        <CheckField
          isChecked={node.stacked ?? false}
          label="Draw as a stack"
          onChange={(isOn) =>
            commit(updateNode(diagram, itemKey, { stacked: toFlag(isOn) }))
          }
        />
      </PanelSection>
      <PanelSection title="Shown when selected">
        <TextField
          isLong
          label="Description"
          onChange={(text) =>
            change({ description: text || undefined }, "description")
          }
          value={node.description ?? ""}
        />
        <TextField
          hint="Without one, the third line is shown."
          label="Remark"
          onChange={(text) =>
            change({ footnote: text || undefined }, "footnote")
          }
          value={node.footnote ?? ""}
        />
      </PanelSection>
      <RectFields
        commit={commit}
        diagram={diagram}
        itemKey={itemKey}
        rect={node}
      />
    </>
  );
}

function GroupPanel({
  diagram,
  commit,
  itemKey,
  group,
}: PanelProps & { itemKey: ItemKey; group: DiagramGroup }) {
  return (
    <>
      <PanelSection title="Group">
        <TextField
          label="Name"
          onChange={(label) =>
            commit(updateGroup(diagram, itemKey, { label }), `${itemKey}.label`)
          }
          value={group.label}
        />
        <ToneField
          label="Color"
          onChange={(tone) => commit(updateGroup(diagram, itemKey, { tone }))}
          value={group.tone}
        />
        <p className="dgm-hint">
          Dragging a group moves the boxes inside it too.
        </p>
      </PanelSection>
      <RectFields
        commit={commit}
        diagram={diagram}
        itemKey={itemKey}
        rect={group}
      />
    </>
  );
}

function EdgePanel({
  diagram,
  commit,
  edge,
}: PanelProps & { edge: DiagramEdge }) {
  const points = parsePath(edge.path);
  const change = (part: Partial<DiagramEdge>, tag?: string) =>
    commit(
      updateEdgeById(diagram, edge.id, (current) => ({ ...current, ...part })),
      tag
    );
  return (
    <>
      <PanelSection title="Arrow">
        <TextField
          label="Label"
          onChange={(text) =>
            change({ label: { ...edge.label, text } }, `edge:${edge.id}.label`)
          }
          value={edge.label.text}
        />
        <ToneField
          label="Color"
          onChange={(tone) => change({ tone })}
          value={edge.tone}
        />
        <ToneField
          label="Label color"
          onChange={(tone) =>
            change({
              label: {
                ...edge.label,
                tone: tone === "neutral" ? undefined : tone,
              },
            })
          }
          value={edge.label.tone ?? "neutral"}
        />
        <CheckField
          isChecked={edge.dashed ?? false}
          label="Dashed"
          onChange={(isOn) => change({ dashed: toFlag(isOn) })}
        />
        <CheckField
          isChecked={edge.bidirectional ?? false}
          label="Points both ways"
          onChange={(isOn) => change({ bidirectional: toFlag(isOn) })}
        />
      </PanelSection>
      <PanelSection title="Line">
        {points ? (
          <>
            <p className="dgm-hint">
              Drag a part of the line to move it, an end to connect it
              elsewhere, or the label.
            </p>
            <div className="dgm-row">
              <button
                className="dgm-button"
                onClick={() =>
                  commit(
                    updateEdgeById(diagram, edge.id, (current) =>
                      setEdgePoints(current, addBend(points))
                    )
                  )
                }
                type="button"
              >
                Add a bend
              </button>
              <button
                className="dgm-button"
                onClick={() =>
                  commit(
                    updateEdgeById(diagram, edge.id, (current) =>
                      rerouteEdge(diagram, current)
                    )
                  )
                }
                type="button"
              >
                Straighten
              </button>
              <button
                className="dgm-button"
                onClick={() =>
                  commit(
                    updateEdgeById(diagram, edge.id, (current) =>
                      setEdgePoints(current, [...points].reverse())
                    )
                  )
                }
                type="button"
              >
                Turn around
              </button>
            </div>
          </>
        ) : (
          <p className="dgm-hint">
            This line has curves, so its shape can only be changed in the JSON.
          </p>
        )}
      </PanelSection>
    </>
  );
}

function LegendRow({
  item,
  onChange,
  onRemove,
}: {
  item: DiagramLegendItem;
  onChange: (item: DiagramLegendItem, tag?: string) => void;
  onRemove: () => void;
}) {
  return (
    <li className="dgm-legend-row">
      <div className="dgm-row">
        <input
          aria-label="Legend text"
          className="dgm-input"
          onChange={(event) =>
            onChange({ ...item, label: event.target.value }, "label")
          }
          value={item.label}
        />
        <button
          aria-label={`Remove ${item.label || "legend item"}`}
          className="dgm-button dgm-icon-button"
          onClick={onRemove}
          type="button"
        >
          <X />
        </button>
      </div>
      {item.kind === "line" ? (
        <div className="dgm-row">
          <ToneField
            label="Color"
            onChange={(tone) => onChange({ ...item, tone })}
            value={item.tone}
          />
          <CheckField
            isChecked={item.dashed ?? false}
            label="Dashed"
            onChange={(isOn) => onChange({ ...item, dashed: toFlag(isOn) })}
          />
        </div>
      ) : (
        <p className="dgm-hint">Explains the stacked boxes</p>
      )}
    </li>
  );
}

function PagePanel({ diagram, commit }: PanelProps) {
  const setLegend = (legend: DiagramLegendItem[], tag?: string) =>
    commit({ ...diagram, legend }, tag);
  return (
    <>
      <PanelSection title="Diagram">
        <TextField
          label="Title"
          onChange={(title) => commit({ ...diagram, title }, "title")}
          value={diagram.title}
        />
        <div className="dgm-grid">
          <NumberField
            label="Width"
            min={100}
            onChange={(width) => commit({ ...diagram, width })}
            value={diagram.width}
          />
          <NumberField
            label="Height"
            min={100}
            onChange={(height) => commit({ ...diagram, height })}
            value={diagram.height}
          />
        </div>
        <button
          className="dgm-button"
          onClick={() => commit(trimPage(diagram))}
          type="button"
        >
          Fit the page to its content
        </button>
      </PanelSection>
      <PanelSection title="Legend">
        <ul className="dgm-legend-list">
          {diagram.legend.map((item, index) => (
            <LegendRow
              item={item}
              // biome-ignore lint/suspicious/noArrayIndexKey: legend items have no ID, and their text changes while typing
              key={index}
              onChange={(next, tag) =>
                setLegend(
                  diagram.legend.map((current, at) =>
                    at === index ? next : current
                  ),
                  tag && `legend.${index}.${tag}`
                )
              }
              onRemove={() =>
                setLegend(diagram.legend.filter((_, at) => at !== index))
              }
            />
          ))}
        </ul>
        <div className="dgm-row">
          <button
            className="dgm-button"
            onClick={() =>
              setLegend([
                ...diagram.legend,
                { kind: "line", label: "New line", tone: "blue" },
              ])
            }
            type="button"
          >
            <Plus />
            Line
          </button>
          <button
            className="dgm-button"
            onClick={() =>
              setLegend([
                ...diagram.legend,
                { kind: "stack", label: "Many at once" },
              ])
            }
            type="button"
          >
            <Plus />
            Stack
          </button>
        </div>
      </PanelSection>
      <PanelSection title="How it works">
        <ul className="dgm-hint dgm-tips">
          <li>Drag from a dot on a box to another box to draw an arrow.</li>
          <li>Hold Shift and drag to select several things.</li>
          <li>Boxes line up with each other. Hold Alt to place them freely.</li>
          <li>Arrow keys move what is selected.</li>
        </ul>
      </PanelSection>
    </>
  );
}

type PropertiesProps = PanelProps & {
  selection: Selection;
  onGroup: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
};

/** Settings of what is selected, or of the whole diagram */
export function Properties({
  diagram,
  commit,
  selection,
  onGroup,
  onDuplicate,
  onDelete,
}: PropertiesProps) {
  const [firstKey] = selection.items;
  const edge = diagram.edges.find(({ id }) => id === selection.edgeId);
  const isSingle = selection.items.size === 1;
  const node = isSingle ? findNode(diagram, firstKey) : undefined;
  const group = isSingle ? findGroup(diagram, firstKey) : undefined;

  if (!edge && selection.items.size === 0) {
    return <PagePanel commit={commit} diagram={diagram} />;
  }
  return (
    <>
      {edge && (
        <EdgePanel
          commit={commit}
          diagram={diagram}
          edge={edge}
          key={edge.id}
        />
      )}
      {node && (
        <NodePanel
          commit={commit}
          diagram={diagram}
          itemKey={firstKey}
          key={firstKey}
          node={node}
        />
      )}
      {group && (
        <GroupPanel
          commit={commit}
          diagram={diagram}
          group={group}
          itemKey={firstKey}
          key={firstKey}
        />
      )}
      {selection.items.size > 1 && (
        <PanelSection title={`${selection.items.size} selected`}>
          <button className="dgm-button" onClick={onGroup} type="button">
            <Group />
            Put a group around them
          </button>
        </PanelSection>
      )}
      <div className="dgm-panel-section dgm-row">
        {!edge && (
          <button className="dgm-button" onClick={onDuplicate} type="button">
            <Copy />
            Duplicate
          </button>
        )}
        <button
          className="dgm-button dgm-danger"
          onClick={onDelete}
          type="button"
        >
          <Trash2 />
          Delete
        </button>
      </div>
    </>
  );
}
