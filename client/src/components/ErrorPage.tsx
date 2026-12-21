import { useRouteError } from "react-router-dom";

export default function ErrorPage() {
  const error = useRouteError();
  console.error(error);

  let message: string;
  if (typeof error === "string") {
    message = error;
  } else if (typeof error === "object" && error !== null) {
    if ("statusText" in error) {
      message = error.statusText as string;
    } else if ("message" in error) {
      message = error.message as string;
    } else {
      message = JSON.stringify(error);
    }
  } else {
    message = "Unknown error";
  }

  return (
    <div className="w-full h-full bg-neutral-100 text-primary-text">
      <p>Sorry, an unexpected error has occurred.</p>
      <p>
        <i>{message}</i>
      </p>
    </div>
  );
}
