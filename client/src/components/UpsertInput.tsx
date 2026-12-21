import { useEffect, useState } from "react";
import { Check } from "react-feather";
import { MoonLoader } from "react-spinners";
import { Container } from "./Container";
import { ErrorDisplay, type ErrorType } from "./ErrorDisplay";
import { Input } from "./Input";

export function UpsertInput({
  label,
  description,
  value,
  type,
  mutate,
  error,
  fetching,
  success,
}: {
  label: string;
  description?: string;
  value: string;
  type: string;
  mutate: (value: string) => void;
  error?: ErrorType | null;
  fetching: boolean;
  success: boolean;
}) {
  const [currentValue, setValue] = useState(value);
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
  }, [fetching, edited, error, success, internalFetching]);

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
      <Input
        defaultValue={value}
        type={type}
        onValueChange={(newValue) => {
          setValue(newValue);
          setEdited(true);
        }}
        onBlur={() => {
          setEdited(true);
          mutate(currentValue);
        }}
        className="rounded-sm"
      />
    </Container>
  );
}
