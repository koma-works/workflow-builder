import { cn } from "@/lib/utils";
import type { SVGProps } from "react";

/** The square mark, with two short lines of text */
export function BrandMark(props: SVGProps<SVGSVGElement> & { text?: (string | null)[] }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={props.width || 512}
      height={props.height || 512}

      className={cn("rounded-2xl text-current w-full h-full", props.className)}
    >
      <title>KOMA</title>
      <rect  width={props.width || 512} height={props.height || 512} fill={"var(--background)"}  strokeWidth="17" strokeLinejoin="miter" strokeMiterlimit="10"/>
      {props.text?.[0] !== null && <text
        x={256}
        y={228}
        textAnchor="middle"
        fontFamily="JetBrains Mono, ui-monospace, monospace"
        fontSize={158}
        fontWeight={700}

        fill="currentColor"
      >
        {props.text?.[0] || "AI"}<tspan fill="#6C8FF5">,</tspan>
      </text>}
      {props.text?.[1] && <text
        x={256}
        y={390}
        textAnchor="middle"
        fontFamily="JetBrains Mono, ui-monospace, monospace"
        fontSize={158}
        fontWeight={700}
        letterSpacing={-6.3}
        fill="currentColor"
      >
        {props.text?.[1] || "SDK"}
      </text>}
    </svg>
  );
}

/** The logo in the header of every page outside the editor */
export function BrandLogo({ text = ["Agent", "Flows"] }: {
  text?: (string | null)[]
}) {
  return (
    <BrandMark
      className="h-16 w-24 rounded text-left"
      text={text}
    />
  );
}
