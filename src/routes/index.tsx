import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

import markup from "../lib/shein-markup.html?raw";
import sheinCss from "../shein.css?url";

const TITLE = "مدير طلبات شي إن — Designed by ENG. Mohammed Alhakeemi 777007874";
const DESCRIPTION = "إدارة طلبات شي إن، الصور، الشحنات والحسابات بسهولة";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "stylesheet", href: sheinCss }],
  }),
  component: Index,
});

declare global {
  interface Window {
    initSheinApp?: () => void;
  }
}

function Index() {
  // The app logic lives in public/shein-app.js and drives this markup directly,
  // so it starts only once the markup is on the page.
  useEffect(() => {
    if (window.initSheinApp) {
      window.initSheinApp();
      return;
    }
    const script = document.createElement("script");
    script.src = "/shein-app.js";
    document.body.appendChild(script);
  }, []);

  return <div data-testid="shein-app" dangerouslySetInnerHTML={{ __html: markup }} />;
}
