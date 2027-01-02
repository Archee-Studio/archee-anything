import { useMemo } from "react";

import { tokenizeArclLine } from "@/lib/arcl";

export function ArclCodeBlock({ source }: { source: string }) {
  const lines = useMemo(() => source.split("\n"), [source]);

  return (
    <pre className="code-block" data-role="source-code">
      {lines.map((line, index) => {
        const num = String(index + 1).padStart(2, " ");
        const tokens = tokenizeArclLine(line);
        return (
          <div className="code-line" key={`${index}-${line.length}`}>
            <span className="code-ln">{num}</span>
            <span className="code-tx">
              {tokens.length === 0
                ? " "
                : tokens.map((tok, tokIndex) => {
                    if (tok.kind === "str") {
                      return (
                        <span className="tok-str" key={tokIndex}>
                          {tok.text}
                        </span>
                      );
                    }
                    if (tok.kind === "num") {
                      return (
                        <span className="tok-num" key={tokIndex}>
                          {tok.text}
                        </span>
                      );
                    }
                    if (tok.kind === "kw") {
                      return (
                        <span className="tok-kw" key={tokIndex}>
                          {tok.text}
                        </span>
                      );
                    }
                    if (tok.kind === "type") {
                      return (
                        <span className="tok-type" key={tokIndex}>
                          {tok.text}
                        </span>
                      );
                    }
                    return tok.text;
                  })}
            </span>
          </div>
        );
      })}
    </pre>
  );
}
