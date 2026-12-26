// Whether the app's small messages have a place on the page. The page of an error has none, and a
// message that was up goes with its place, without a word to whoever showed it.
import { useEffect } from "react";

type Follower = (isThere: boolean) => void;

let isThere = false;
const followers = new Set<Follower>();

function change(next: boolean) {
  isThere = next;
  for (const follower of followers) follower(next);
}

/** The place now, and a way to hear when it comes or goes. */
export const noticePlace = {
  isThere: (): boolean => isThere,
  follow: (follower: Follower): (() => void) => {
    followers.add(follower);
    return () => void followers.delete(follower);
  },
};

/** For what stands around the place, and comes and goes with it. */
export function useNoticePlace(): void {
  // oxlint-disable-next-line combraton/no-unreasoned-state-sync -- says that the messages of the app are on the page, to code outside of React
  useEffect(() => {
    change(true);
    return () => change(false);
  }, []);
}
