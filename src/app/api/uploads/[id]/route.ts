import { getUpload } from "@shared/uploads";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const upload = await getUpload(id);
  if (!upload) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(new Uint8Array(upload.data), {
    headers: {
      "Content-Type": upload.contentType,
      "Content-Disposition": `inline; filename="${upload.filename.replace(/[^\w.\-]+/g, "-")}"`,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
