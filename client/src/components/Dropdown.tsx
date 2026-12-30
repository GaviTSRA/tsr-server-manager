import { useState } from "react";
import { ChevronDown, ChevronUp } from "react-feather";

export type DropdownProps = {
  onSelect: (value: string) => void;
  placeholder?: string;
  color?: string;
  values:
    | string[]
    | {
        value: string;
        label: string;
        description: string;
      }[];
  defaultValue?: string;
  render?: (option: string) => React.ReactNode;
};

export function Dropdown({
  values,
  onSelect,
  placeholder,
  defaultValue,
  render = (option: string) => <p>{option}</p>,
  color = "bg-neutral-300 hover:bg-neutral-400 border-neutral-500",
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(defaultValue);

  return (
    <div onClick={() => setOpen(!open)} className="relative cursor-pointer">
      <div
        className={
          `flex flex-row items-center select-none p-2 border ${color} ` +
          (open ? "rounded-t-sm " : "rounded-sm ") +
          (selected ? "" : "text-secondary-text")
        }
      >
        {selected && typeof values[0] === "string" && render(selected)}
        {selected && typeof values[0] !== "string" && (
          <p>
            {(
              values.find(
                (entry) =>
                  typeof entry !== "string" && entry.value === selected,
              ) as
                | {
                    label: string;
                  }
                | undefined
            )?.label ?? ""}
          </p>
        )}
        <p>{!selected && (placeholder ?? "Select an option...")}</p>
        <div className="ml-auto text-secondary-text">
          {open && <ChevronUp />}
          {!open && <ChevronDown />}
        </div>
      </div>
      {open && (
        <div className="absolute w-full shadow-lg border-x border-b border-neutral-500 rounded-b">
          <div
            className="fixed top-0 left-0 w-full h-full z-50"
            onClick={() => setOpen(false)}
          ></div>
          {values.map((value) => {
            if (typeof value === "string") {
              return (
                <div
                  className={`relative w-full z-60 cursor-pointer ${color} p-2 last:rounded-b`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpen(false);
                    setSelected(value);
                    onSelect(value);
                  }}
                  key={value}
                >
                  {render(value)}
                </div>
              );
            } else {
              return (
                <div
                  className={`relative w-full z-60 cursor-pointer ${color} px-2 py-1 last:rounded-b`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpen(false);
                    setSelected(value.value);
                    onSelect(value.value);
                  }}
                  key={value.label}
                >
                  <div className="flex flex-col">
                    <p>{value.label}</p>
                    <p className="text-secondary-text text-sm">
                      {value.description}
                    </p>
                  </div>
                </div>
              );
            }
          })}
        </div>
      )}
    </div>
  );
}
