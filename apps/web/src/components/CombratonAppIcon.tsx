// The production icon, as GitHub shows the Combraton app, whatever this build's channel.
import appIconUrl from "../../../../assets/prod/combraton-black-web-apple-touch-180.png";

export function CombratonAppIcon(props: { readonly className?: string }) {
  return <img src={appIconUrl} alt="" className={props.className} />;
}
