import { NextResponse } from "next/server";
import { MAX_UPLOAD_BYTES, saveUpload } from "@shared/uploads";
import { apiUser, jsonError } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await apiUser();
  if (!user) {
    return jsonError("Sign in required", 401);
  }
  if (!user.access.canEdit) {
    return jsonError("Administrator access required", 403);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("Expected a multipart form with an image.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return jsonError("Choose an image to upload.");
  }
  if (!file.type.startsWith("image/")) {
    return jsonError("Only PNG, JPEG, GIF and WebP images are supported.");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return jsonError("The image is too large. The limit is 6 MB.");
  }

  try {
    const saved = await saveUpload(file.name, file.type, Buffer.from(await file.arrayBuffer()));
    const origin =
      process.env.APP_URL?.trim().replace(/\/+$/, "") || new URL(request.url).origin;
    return NextResponse.json({
      ok: true,
      id: saved.id,
      url: `${origin}/api/uploads/${saved.id}`,
      path: `/api/uploads/${saved.id}`,
    });
  } catch (error) {
    console.error("[api] Could not store the upload:", error);
    return jsonError("Could not store the image. Check MONGODB_URI.", 500);
  }
}
