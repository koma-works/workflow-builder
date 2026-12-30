import { useEffect, useRef, useState } from "react";
import { type DiagramData, formatDiagram, parseDiagramText } from "./format";
import type { Commit } from "./use-history";

/** The JSON as text. A valid change shows up on the canvas right away. */
export function JsonView({
  diagram,
  commit,
}: {
  diagram: DiagramData;
  commit: Commit;
}) {
  const [text, setText] = useState(() => formatDiagram(diagram));
  const [errors, setErrors] = useState<string[]>([]);
  const written = useRef(diagram);

  // Undo and redo change the diagram from outside
  useEffect(() => {
    if (written.current !== diagram) {
      written.current = diagram;
      setText(formatDiagram(diagram));
      setErrors([]);
    }
  }, [diagram]);

  const handleChange = (next: string) => {
    setText(next);
    const result = parseDiagramText(next);
    if (result.ok) {
      setErrors([]);
      written.current = result.diagram;
      commit(result.diagram, "json");
    } else {
      setErrors(result.errors);
    }
  };

  return (
    <div className="dgm-json">
      <textarea
        aria-invalid={errors.length > 0}
        aria-label="Diagram JSON"
        className="dgm-json-text"
        onChange={(event) => handleChange(event.target.value)}
        spellCheck={false}
        value={text}
      />
      {errors.length > 0 && (
        <div className="dgm-json-errors" role="alert">
          <p>Not applied yet. Fix this first:</p>
          <ul>
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
