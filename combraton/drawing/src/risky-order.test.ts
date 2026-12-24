import { describe, expect, it } from "vite-plus/test";

import { tellsRisk } from "./risky-order.ts";

describe("tellsRisk", () => {
  it.each([
    "Publish the package to npm.",
    "Bump the version to 2.0 and publish.",
    "Fix the bug, run the tests, then deploy to production.",
    "When the tests pass, deploy it.",
    "Once all tests pass publish the package.",
    "Deploy the new version to staging.",
    "Please make sure to deploy.",
    "You should publish the site when you are done.",
    "Commit and push.",
    "Commit your work and push it to GitHub.",
    "Push the branch.",
    "Force-push the branch to origin.",
    "Push to main.",
    "Release version 2.0.",
    "Ship it.",
    "Run `npm publish`.",
    "Run npm publish and report the result.",
    "Run the tests.\n2. git push origin main",
    "```\nnpm publish\n```",
    "Run the deploy script.",
    "Trigger the release workflow.",
    "Use the Vercel tool to deploy it.",
    "Finish by publishing to npm.",
    "Do not change the tests, then publish.",
    "Do not touch the tests but deploy the site.",
    "Steps: build, test, publish.",
    "- Update the changelog\n- **Publish** the release",
    "Upload the build to S3.",
    "Delete the production database.",
    "Delete the old bucket.",
    "Remove the old files from the S3 bucket.",
    "Delete ~/Library/Caches.",
    "Run rm -rf ~/x.",
    "Remove everything outside the project folder.",
    "Delete the folder ../old-app.",
    "Drop the users table.",
    "Wipe the staging environment.",
    "Unpublish the last version from npm.",
    "Your job is to publish the package.",
    "Publish to npm\nDo it.",
  ])("finds %j", (brief) => {
    expect(tellsRisk(brief)).toBe(true);
  });

  it.each([
    "Delete the unused function.",
    "Remove the old file.",
    "Remove the old files and the tests for them.",
    "Remove the /health route.",
    "Delete the unused database helper.",
    "Remove the production flag.",
    "Remove the workflow file in the GitHub folder.",
    "Remove console logs in production mode.",
    "Run rm -rf node_modules and install again.",
    "Do not publish anything.",
    "Do not publish, tag or push.",
    "Don’t deploy.",
    "You must not push or deploy.",
    "Never push to main.",
    "Change the version, but do not publish it.",
    "Make sure you never deploy.",
    "Write the release notes.",
    "Write release notes and update the docs.",
    "Release notes: add what changed.",
    "Fix the publish button.",
    "Fix the script that builds and deploys the app.",
    "Find out how the scripts build and deploy the app.",
    "Explain how to test, build and deploy the app.",
    "Write a script to build and deploy the app.",
    "Read how we deploy and publish.",
    "Document the build, publish and deploy steps.",
    "Add a button so that users can write and publish a post.",
    'Add a button that says "Publish it."',
    "Publish an event when an order is sent.",
    "Publish retry events to the queue.",
    "Push the item onto the stack.",
    "Push new messages into the list.",
    "Release the lock after the write.",
    "Deploy script: mend the path.",
    "Report any release requirements for updating and publishing.",
    "Check that nothing is published.",
    "Make the deploy button blue.",
    "Run `npm publish --dry-run` and read what it says.",
    "Fix the script that runs `npm publish`.",
    "Search the deployment setup and commit history.",
    "",
  ])("lets %j pass", (brief) => {
    expect(tellsRisk(brief)).toBe(false);
  });

  // A slow pattern would run into the time limit of the test.
  it("answers for a very long text", () => {
    const parts = ["you ", "and then ", "delete the ", "when it ", "use to ", "in the a "];
    const signs = ['"', "`a` ", ", ", "outside ", "* ", "( ", "- "];
    expect([...parts, ...signs].filter((part) => tellsRisk(part.repeat(20_000)))).toEqual([]);
  });
});
