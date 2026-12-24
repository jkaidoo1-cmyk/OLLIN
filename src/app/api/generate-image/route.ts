import { NextRequest, NextResponse } from "next/server";
import { drawQuestionFigure } from "@/lib/ai/figure-drawer";
import { saveGeneratedFigure } from "@/lib/figure-store";
import { normalizeFigure } from "@/lib/question-figure";
import { getSessionUser } from "@/lib/session";
import { checkThrottle } from "@/lib/rate-limit";
import { keepAliveResponse } from "@/lib/keep-alive";

// One drawing call plus storage, inside the host's function budget.
export const maxDuration = 60;

/**
 * Draw a picture for a question from its description and return the image
 * figure. Drawing takes several seconds, so the answer goes through the
 * keep-alive stream like question generation.
 */
export async function POST(request: NextRequest) {
  return keepAliveResponse(() => handle(request));
}

async function handle(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) {
      return NextResponse.json(
        { error: "Please log in to make pictures for questions." },
        { status: 401 }
      );
    }
    const limit = checkThrottle(request, "generate-image", 20, 60_000);
    if (limit.blocked) {
      return NextResponse.json(
        { error: limit.message },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    let body: { prompt?: string; question?: string; title?: string; caption?: string };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "The request could not be read. Please try again." }, { status: 400 });
    }

    const prompt = String(body.prompt || "").replace(/\s+/g, " ").trim();
    const question = String(body.question || "").replace(/\s+/g, " ").trim().slice(0, 600);
    const title = String(body.title || "").replace(/\s+/g, " ").trim().slice(0, 90);
    const caption = String(body.caption || "").replace(/\s+/g, " ").trim().slice(0, 90);
    if (prompt.length < 8) {
      return NextResponse.json(
        { error: "Describe the picture the question needs, for example: series circuit with a 12 V battery, switch, 4 ohm resistor and ammeter." },
        { status: 400 }
      );
    }
    if (prompt.length > 700) {
      return NextResponse.json({ error: "Keep the picture description under 700 characters." }, { status: 400 });
    }

    const { svg } = await drawQuestionFigure(prompt, {
      question,
      deadlineAt: Date.now() + 45_000,
      onUsage: async ({ keyId, inputTokens, outputTokens }) => {
        try {
          const { recordKeyUsage } = await import("@/lib/ai/key-rotation");
          await recordKeyUsage(keyId, inputTokens, outputTokens);
        } catch { /* non-critical */ }
      },
    });

    const { src } = await saveGeneratedFigure(svg);
    const figure = normalizeFigure({
      kind: "image",
      src,
      prompt,
      title: title || undefined,
      caption: caption || undefined,
    });
    if (!figure) {
      return NextResponse.json(
        { error: "The picture could not be saved. Please try again." },
        { status: 500 }
      );
    }
    return NextResponse.json({ figure });
  } catch (err) {
    console.error("[generate-image] failed:", err instanceof Error ? err.message : err);
    const message =
      err instanceof Error && /try again|admin|too long|busy|could not/i.test(err.message)
        ? err.message
        : "Could not make the picture. Please try again.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
