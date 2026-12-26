// The question before a pull request names the place that it goes to, and never the password in an address.
import { expect, it } from "@effect/vitest";

import { pushedPlace } from "./pushAddresses.ts";

const folder = "a folder on this computer";

it.each([
  ["https://github.com/a-person/shop.git", "github.com/a-person/shop"],
  ["https://a-person:the-password@github.com/a-person/shop.git", "github.com/a-person/shop"],
  ["ssh://git@example.com:2222/a-person/shop.git", "example.com/a-person/shop"],
  ["git@github.com:a-person/shop.git", "github.com/a-person/shop"],
  ["D:\\projects\\shop.git", folder],
  ["D:/projects/shop.git", folder],
  ["\\\\server\\share\\shop.git", folder],
  ["/srv/git/shop.git", folder],
  ["../shop.git", folder],
  ["./a:b/shop.git", folder],
  ["file:///srv/git/shop.git", folder],
  ["file:///D:/projects/shop.git", folder],
])("%s is %s", (url, place) => {
  expect(pushedPlace(url)).toBe(place);
});
