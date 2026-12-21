import type { TRPCClientErrorLike } from "@trpc/client";
import type { DefaultErrorShape } from "@trpc/server/unstable-core-do-not-import";
import { Check } from "react-feather";
import { MoonLoader } from "react-spinners";
import { ErrorDisplay } from "./ErrorDisplay";

const variants = {
  neutral:
    "border-b-2 bg-neutral-400 border-neutral-600 hover:bg-neutral-500 active:bg-neutral-600 disabled:bg-neutral-300 text-white disabled:text-secondary-text",
  confirm:
    "border-b-2 bg-neutral-400 border-confirm hover:bg-confirm-hover active:bg-confirm-active disabled:border-confirm-disabled disabled:bg-neutral-300 text-white disabled:text-secondary-text",
  danger:
    "border-b-2 bg-neutral-400 border-cancel hover:bg-cancel-hover active:bg-cancel-active disabled:border-cancel-disabled disabled:bg-neutral-300 text-white disabled:text-secondary-text",
};

export function Button({
  children,
  onClick,
  className = "",
  variant = "neutral",
  disabled = false,
  icon,
  query,
}: {
  children?: React.ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  variant?: "neutral" | "confirm" | "danger";
  className?: string;
  icon?: React.ReactNode;
  query?: {
    isSuccess: boolean;
    isPending: boolean;
    error: TRPCClientErrorLike<{
      input: unknown;
      output: unknown;
      transformer: true;
      errorShape: DefaultErrorShape;
    }> | null;
  };
}) {
  let actualIcon = icon;

  if (query?.isPending) {
    actualIcon = <MoonLoader size={18} color={"#FFFFFF"} />;
  }
  if (query?.isSuccess) {
    actualIcon = <Check size={20} color={"green"} strokeWidth={4} />;
  }

  return (
    <button
      className={`flex flex-row items-center gap-2 rounded px-2 py-1 transition-colors ${variants[variant]} ${className}`}
      onClick={onClick}
      disabled={disabled}
    >
      {query?.error && <ErrorDisplay error={query.error} />}
      {!query?.error && (
        <>
          {actualIcon}
          {children}
        </>
      )}
    </button>
  );
}
