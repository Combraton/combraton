# Brand

## What it is

Our name, our version, our mark and the credit to T3 Code. T3 Code's trademark rules ask a fork
to use its own name and logo. The name in T3's files comes from [upstream](../upstream/README.md), which
renames each release before we merge it.

## How to use it

After changing `mark.svg` or the icon colours, run `node combraton/brand/make-icons.ts` and
commit the files it writes: in `icons/` for the desktop app, and in `apps/web/public/` and `apps/docs/public/`.
The pictures `apps/desktop/resources/dmg/*.svg` hold a copy of the mark; change that by hand.

## Rules

- No picture of T3's mark stays here. A search for the name does not find a drawing, so look at new pictures of a T3 release.
- The app names T3 Code in the credit line only, on Settings → About. When we move to a newer T3 Code, change
  `UPSTREAM_VERSION` in `product.ts`. The credit line shows it, and the server picks with it which versions of an agent fit.
- `PRODUCT_VERSION` is the only place of our own number. [releasing.md](../docs/releasing.md) says when it changes.

## Where things are

| File            | What it holds                                   |
| --------------- | ----------------------------------------------- |
| `product.ts`    | Our version number, and that of our T3 Code     |
| `credit.ts`     | The credit line                                 |
| `mark.svg`      | The logo                                        |
| `make-icons.ts` | Makes every icon from the mark                  |
| `icons/`        | The icons of the desktop app, for every channel |

## How to test it

`node combraton/scripts/check-name.ts` finds T3's name anywhere in the source. For the mark, build the app and look.
