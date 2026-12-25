/** Says that another window has started the new path, and that a note was not sent. */
export function TooLate({ hasNote }: { readonly hasNote: boolean }) {
  return (
    <p role="alert" className="text-sm font-medium">
      This work has its new path already.{hasNote ? " Your note was not sent." : ""}
    </p>
  );
}
