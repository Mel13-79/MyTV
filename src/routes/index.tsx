import { createFileRoute } from "@tanstack/react-router";
import { MyTvApp } from "@/components/mytv/app";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <MyTvApp />;
}
