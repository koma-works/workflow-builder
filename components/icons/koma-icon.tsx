import { cn } from "@/lib/utils";
import type { SVGProps } from "react";

export function KomaIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={512}
      height={512}

      className={cn("rounded-2xl text-current", props.className)}
    >
      <title>KOMA</title>
      <rect  width={512} height={512} fill={"var(--background)"}  strokeWidth="17" strokeLinejoin="miter" strokeMiterlimit="10"/>
      <text
        x={256}
        y={228}
        textAnchor="middle"
        fontFamily="JetBrains Mono, ui-monospace, monospace"
        fontSize={158}
        fontWeight={700}
        letterSpacing={-6.3}
        fill="currentColor"
      >
        AI<tspan fill="#6C8FF5">,</tspan>
      </text>
      <text
        x={256}
        y={390}
        textAnchor="middle"
        fontFamily="JetBrains Mono, ui-monospace, monospace"
        fontSize={158}
        fontWeight={700}
        letterSpacing={-6.3}
        fill="currentColor"
      >
        FLOW
      </text>
    </svg>
  );
}
