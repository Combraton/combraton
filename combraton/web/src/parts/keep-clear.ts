/**
 * A `ref` for a sticky row at the lower edge of what scrolls: a page, or a place with `data-scrolls`.
 * What gets the keyboard is scrolled to above the row, never behind it. A row that would take a good
 * part of the place, with large letters on a phone, goes with the rest instead.
 */
export function keepClear(row: HTMLElement | null) {
  const place = row?.closest<HTMLElement>("main, [data-scrolls]");
  if (!row || !place) return undefined;
  const look = () => {
    const stays = row.offsetHeight < place.clientHeight / 3;
    row.style.position = stays ? "" : "static";
    place.style.scrollPaddingBottom = stays ? `${row.offsetHeight + 4}px` : "";
  };
  const sizes = new ResizeObserver(look);
  sizes.observe(row);
  sizes.observe(place);
  look();
  return () => {
    sizes.disconnect();
    place.style.scrollPaddingBottom = "";
  };
}
