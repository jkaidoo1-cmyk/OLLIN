import { mkdir, writeFile } from "fs/promises";
import { join } from "path";
import { randomUUID } from "crypto";

/**
 * Stores pictures the site draws for questions and returns a URL the quiz page
 * can show.
 *
 * Supabase Storage first so a picture works on every host; a local folder
 * (public/generated) when Supabase is not configured, which is the local dev
 * case. Files get a random name, so a picture never changes under a URL that
 * was already handed out.
 */
const BUCKET = "question-images";

export async function saveGeneratedFigure(svg: string): Promise<{ src: string }> {
  const name = `fig-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}.svg`;
  const body = Buffer.from(svg, "utf8");

  try {
    const { createAdminClient } = await import("@/lib/supabase/server");
    const supabase = await createAdminClient();
    if (supabase) {
      try {
        const { data: buckets } = await supabase.storage.listBuckets();
        if (!buckets?.some((b) => b.name === BUCKET)) {
          // A public bucket: pictures are shown to quiz takers who are not signed in.
          await supabase.storage.createBucket(BUCKET, {
            public: true,
            allowedMimeTypes: ["image/svg+xml"],
            fileSizeLimit: "200KB",
          });
        }
        const upload = await supabase.storage.from(BUCKET).upload(name, body, {
          contentType: "image/svg+xml",
          cacheControl: "31536000",
          upsert: false,
        });
        if (!upload.error) {
          const { data } = supabase.storage.from(BUCKET).getPublicUrl(name);
          if (data?.publicUrl) return { src: data.publicUrl };
        } else {
          console.error("[figure-store] upload failed:", upload.error.message);
        }
      } catch (err) {
        console.error(
          "[figure-store] Supabase storage failed:",
          err instanceof Error ? err.message : err
        );
      }
    }
  } catch (err) {
    console.error(
      "[figure-store] Supabase unavailable:",
      err instanceof Error ? err.message : err
    );
  }

  // Local fallback: public/generated is served at /generated/<name>.
  const dir = join(process.cwd(), "public", "generated");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), body);
  return { src: `/generated/${name}` };
}
