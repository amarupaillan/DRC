import { createFileRoute } from "@tanstack/react-router";

import { PcbQaPage } from "../components/pcbqa/PcbQaPage";

export const Route = createFileRoute("/_chat/pcbqa")({
  component: PcbQaPage,
});
