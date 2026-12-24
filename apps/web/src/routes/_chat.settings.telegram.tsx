import { createFileRoute } from "@tanstack/react-router";
import { TelegramSettingsPage } from "../combraton/TelegramSettingsPage";

export const Route = createFileRoute("/_chat/settings/telegram")({
  component: TelegramSettingsPage,
});
