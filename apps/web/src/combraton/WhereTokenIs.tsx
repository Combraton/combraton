import { useGT } from "gt-react";

/** Where a person finds what the sign-in page asks for. The desktop app signs in by itself. */
export function WhereTokenIs({ methods }: { readonly methods: readonly string[] }) {
  const gt = useGT();
  return methods.includes("desktop-bootstrap") ? null : (
    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
      {gt`The token is in the terminal where Combraton was started, at the end of the pairing address, after "token=". Opening that whole address signs you in too.`}
    </p>
  );
}
