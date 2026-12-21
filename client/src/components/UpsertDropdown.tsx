import type { TRPCClientErrorLike } from "@trpc/client";
import type { DefaultErrorShape } from "@trpc/server/unstable-core-do-not-import";
import { useEffect, useState } from "react";
import { Check } from "react-feather";
import { MoonLoader } from "react-spinners";
import { Container } from "./Container";
import { Dropdown, type DropdownProps } from "./Dropdown";
import { ErrorDisplay } from "./ErrorDisplay";

type ErrorType = TRPCClientErrorLike<{
  input: unknown;
  output: unknown;
  transformer: true;
  errorShape: DefaultErrorShape;
}>;

export function UpsertDropdown({
  label,
  description,
  mutate,
  error,
  fetching,
  success,
  ...dropdownProps
}: {
  label: string;
  description?: string;
  mutate: (value: string) => void;
  error?: ErrorType | null;
  fetching: boolean;
  success: boolean;
} & Omit<DropdownProps, "onSelect">) {
  const [edited, setEdited] = useState(false);
  const [internalError, setInternalError] = useState(
    undefined as ErrorType | undefined | null,
  );
  const [internalFetching, setInternalFetching] = useState(false);
  const [internalSuccess, setInternalSuccess] = useState(false);

  useEffect(() => {
    if (edited) {
      if (!internalFetching) {
        setInternalFetching(fetching);
        if (fetching) {
          setInternalError(null);
          setInternalSuccess(false);
        }
      }
      if (error) {
        setInternalError(error);
        setInternalFetching(false);
        setEdited(false);
      }
      if (success) {
        setInternalSuccess(success);
        setInternalFetching(false);
        setEdited(false);
      }
    }
  }, [fetching, error, success, edited, internalFetching]);

  return (
    <Container
      title={
        <>
          <p className="font-bold mr-auto">{label}</p>
          {internalFetching && <MoonLoader size={18} color="white" />}
          {internalError && <ErrorDisplay error={internalError} size="small" />}
          {internalSuccess && (
            <Check size={20} color={"green"} strokeWidth={4} />
          )}
        </>
      }
    >
      <p className="text-secondary-text mb-2">{description}</p>
      <Dropdown
        onSelect={(value) => {
          setEdited(true);
          mutate(value);
        }}
        {...dropdownProps}
      />
    </Container>
  );
}
