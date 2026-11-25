import { cn } from "@/lib/cn";

type LetterTileProps = {
  letter: string;
  size?: "sm" | "lg";
  className?: string;
};

export function LetterTile({ letter, size = "lg", className }: LetterTileProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-2xl bg-ink font-black text-paper shadow-[0_5px_0_rgba(23,19,42,0.25)]",
        size === "lg" ? "h-20 w-20 text-5xl" : "h-12 w-12 text-2xl",
        className,
      )}
    >
      {letter}
    </div>
  );
}
