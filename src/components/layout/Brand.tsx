import { LOGO_BOX, LOGO_COLOR, LOGO_PATH } from "@/lib/logo";

export function Brand() {
  return (
    <span className="flex items-center gap-2.5 font-semibold">
      <svg aria-hidden viewBox={`${LOGO_BOX.x} ${LOGO_BOX.y} ${LOGO_BOX.width} ${LOGO_BOX.height}`} className="h-7 w-auto shrink-0">
        <path d={LOGO_PATH} fill={LOGO_COLOR} />
      </svg>
      Bellatrix Panel
    </span>
  );
}
