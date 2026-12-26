import { createFileRoute } from "@tanstack/react-router";

import { ChatRoutePage } from "../combraton/pages";

function DrawingRoute() {
  const { environmentId, chatId } = Route.useParams();
  return <ChatRoutePage key={chatId} environmentId={environmentId} chatId={chatId} />;
}

export const Route = createFileRoute("/_chat/drawing/$environmentId/$chatId")({
  component: DrawingRoute,
});
