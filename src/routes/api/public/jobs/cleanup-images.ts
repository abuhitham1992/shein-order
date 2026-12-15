import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { z } from "zod";

export const Route = createFileRoute("/api/public/jobs/cleanup-images")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const failure = await authenticateCronRequest(request);
        if (failure) return failure;
        const body = z.object({ kind: z.literal("image-retention") }).safeParse(
          await request.json().catch(() => null),
        );
        if (!body.success) return new Response("Invalid request", { status: 400 });
        try {
          const { cleanupExpiredImages } = await import("@/lib/image-retention.server");
          return Response.json(await cleanupExpiredImages());
        } catch (error) {
          console.error("Image cleanup failed", error);
          return new Response("Image cleanup failed", { status: 500 });
        }
      },
    },
  },
});