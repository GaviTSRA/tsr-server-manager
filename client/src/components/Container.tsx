import { clsx } from "clsx";
import type { LegacyRef } from "react";

type InputProps = {
  className?: string;
  expanded?: boolean;
  onClick?: () => void;
  innerRef?: LegacyRef<HTMLDivElement>;
  title?: React.ReactNode;
  children: React.ReactNode;
};

export function Container({
  className,
  onClick,
  expanded,
  innerRef,
  children,
  title,
}: InputProps) {
  return (
    <div
      onClick={onClick}
      className={clsx("shadow-xl", {
        "h-full": expanded,
        "h-fit": !expanded,
      })}
    >
      {title && (
        <div className="border-neutral-400 border-x border-t rounded-t">
          <div className="w-full flex flex-row items-center gap-1 px-2 py-1 bg-neutral-200 rounded-t border-b border-neutral-400">
            {title}
          </div>
        </div>
      )}
      <div
        className={clsx(
          "bg-neutral-200 border-neutral-400 border-x border-b rounded-b p-1",
          {
            "rounded-t border-t": title === undefined,
            [className ?? ""]: true,
          },
        )}
        ref={innerRef}
      >
        {children}
      </div>
    </div>
  );
}
